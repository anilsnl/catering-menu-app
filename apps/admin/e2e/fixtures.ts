// Ortak test düzeneği: Supabase taklidi, CSP uygulaması ve oturum hazırlama.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test as base, expect, type Page } from "@playwright/test";

const tenant = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
) as {
  supabase: { url: string; projectRef: string };
};
export const SUPABASE = tenant.supabase.url;
const STORAGE_KEY = `sb-${new URL(SUPABASE).hostname.split(".")[0]}-auth-token`;
export const PASSWORD = "dogru-sifre-123";

type Person = { id: string; email: string; role: "catering_admin" | "firm_admin" | null; full_name: string };
export const PEOPLE: Record<"admin" | "yetkili" | "profilsiz", Person> = {
  admin: {
    id: "00000000-0000-0000-0000-0000000000a1",
    email: "admin@test.local",
    role: "catering_admin",
    full_name: "Ayşe Admin",
  },
  yetkili: {
    id: "00000000-0000-0000-0000-0000000000b1",
    email: "yetkili@test.local",
    role: "firm_admin",
    full_name: "Burak Yetkili",
  },
  profilsiz: {
    id: "00000000-0000-0000-0000-0000000000c1",
    email: "kimse@test.local",
    role: null,
    full_name: "",
  },
};
const FIRMS = [{ id: "00000000-0000-0000-0000-00000000f001", name: "Aksoy Lojistik" }];

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function sessionFor(p: Person) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = {
    id: p.id,
    aud: "authenticated",
    role: "authenticated",
    email: p.email,
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-12-01T00:00:00Z",
  };
  return {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: p.id, email: p.email, role: "authenticated", exp })}.imza`,
    refresh_token: `yenile-${p.id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user,
  };
}
/** İstekteki JWT'nin `sub` alanından kişi (imza doğrulanmaz; taklit sunucu). */
function personByToken(auth: string | undefined): Person | undefined {
  const payload = auth?.replace(/^Bearer /, "").split(".")[1];
  if (!payload) return undefined;
  try {
    const { sub } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub?: string };
    return Object.values(PEOPLE).find((p) => p.id === sub);
  } catch {
    return undefined;
  }
}

/** `_headers` dosyasından CSP (build çıktısı). */
const csp = () =>
  readFileSync(fileURLToPath(new URL("../dist/_headers", import.meta.url)), "utf8")
    .split("\n")
    .find((l) => l.trim().startsWith("Content-Security-Policy:"))!
    .split(": ")
    .slice(1)
    .join(": ")
    .replace(" upgrade-insecure-requests", "")
    .replace(/; $/, "");

export type Mock = { rest: string[] };

export const test = base.extend<{ mock: Mock; cspViolations: string[] }>({
  // Her testte otomatik: CSP uygulanır ve ihlal varsa test kalır
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      await page.exposeFunction("__cspViolation", (v: string) => violations.push(v));
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) =>
          // @ts-expect-error test köprüsü
          window.__cspViolation(`${e.violatedDirective} ${e.blockedURI}`),
        );
      });
      // Belge yanıtlarına Cloudflare'deki CSP eklenir (vite preview _headers okumaz)
      await page.route("http://127.0.0.1:5180/**", async (route) => {
        if (route.request().resourceType() !== "document") return route.fallback();
        const response = await route.fetch();
        await route.fulfill({
          response,
          headers: { ...response.headers(), "content-security-policy": csp() },
        });
      });
      await use(violations);
      expect(violations, "CSP ihlali").toEqual([]);
    },
    { auto: true },
  ],
  // Her testte otomatik: Supabase istekleri taklit edilir, ağa çıkılmaz
  mock: [
    async ({ page }, use) => {
      const mock: Mock = { rest: [] };
      await page.route(`${SUPABASE}/**`, async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const who = personByToken(req.headers()["authorization"]);
        const json = (status: number, body: unknown) =>
          route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

        if (url.pathname === "/auth/v1/token") {
          const body = req.postDataJSON() as { email?: string; password?: string };
          const p = Object.values(PEOPLE).find((x) => x.email === body.email);
          if (!p || body.password !== PASSWORD) {
            return json(400, {
              code: 400,
              error_code: "invalid_credentials",
              msg: "Invalid login credentials",
            });
          }
          return json(200, sessionFor(p));
        }
        if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204 });
        if (url.pathname === "/auth/v1/recover") return json(200, {});
        if (url.pathname === "/auth/v1/user") return who ? json(200, sessionFor(who).user) : json(401, {});
        if (url.pathname.startsWith("/rest/v1/")) {
          const table = url.pathname.slice("/rest/v1/".length);
          mock.rest.push(table);
          if (!who) return json(401, { message: "JWT" });
          if (table === "profiles") {
            const rows = who.role ? [{ role: who.role, full_name: who.full_name }] : [];
            const single = (req.headers()["accept"] ?? "").includes("vnd.pgrst.object");
            return single ? (rows[0] ? json(200, rows[0]) : json(406, {})) : json(200, rows);
          }
          if (table === "firms") return json(200, who.role === "firm_admin" ? FIRMS : []);
          return json(200, []);
        }
        return json(404, {});
      });
      await use(mock);
    },
    { auto: true },
  ],
});

/** Oturumu doğrudan Supabase Auth deposuna yazar (giriş akışını her testte tekrarlamamak için). */
export async function signInAs(page: Page, who: keyof typeof PEOPLE) {
  const s = sessionFor(PEOPLE[who]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    STORAGE_KEY,
    JSON.stringify(s),
  ] as const);
}

export { expect, STORAGE_KEY };
