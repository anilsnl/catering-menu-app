// Menü giriş testleri: RPC taklidi ve CSP uygulaması. Ağa çıkılmaz.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { enforceCsp } from "@cma/ui/e2e/csp";
import { test as base, expect } from "@playwright/test";

const tenant = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
) as {
  supabase: { url: string };
};
export const SUPABASE = tenant.supabase.url;
const HEADERS_FILE = fileURLToPath(new URL("../dist/_headers", import.meta.url));

export const QR = "qr-aksoy-0123456789";
export const FIRM = { name: "Aksoy Lojistik", slug: "aksoy", logo_path: null };

/** Taklit sunucunun davranışı testte değiştirilebilir. */
export type Mock = {
  calls: { fn: string; args: Record<string, unknown>; headers: Record<string, string> }[];
  /** `employee_login` yanıtı; varsayılan: Yılmaz / 4521 doğru, diğerleri invalid_credentials. */
  login?: (args: Record<string, unknown>) => unknown;
  firmInactive?: boolean;
};

export const test = base.extend<{ mock: Mock; cspViolations: string[] }>({
  cspViolations: [
    async ({ page }, use) => {
      const violations = await enforceCsp(page, "http://127.0.0.1:5181", HEADERS_FILE);
      await use(violations);
      expect(violations, "CSP ihlali").toEqual([]);
    },
    { auto: true },
  ],
  mock: [
    async ({ page }, use) => {
      const mock: Mock = { calls: [] };
      await page.route(`${SUPABASE}/**`, async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const json = (body: unknown, status = 200) =>
          route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
        const fn = url.pathname.replace("/rest/v1/rpc/", "");
        const args = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        mock.calls.push({ fn, args, headers: req.headers() });
        if (fn === "firm_login_info") {
          if (args.p_slug !== FIRM.slug || args.p_qr_token !== QR)
            return json({ ok: false, error: "invalid" });
          if (mock.firmInactive) return json({ ok: false, error: "inactive", firm: { name: FIRM.name } });
          return json({ ok: true, firm: FIRM, kvkk_url: "https://ornek.test/kvkk" });
        }
        if (fn === "employee_login") {
          if (mock.login) return json(mock.login(args));
          const ok = args.p_last_name === "Yılmaz" && args.p_last4 === "4521" && args.p_qr_token === QR;
          return json(
            ok
              ? {
                  ok: true,
                  token: "oturum-token",
                  expires_at: new Date(Date.now() + 3600_000).toISOString(),
                  employee: { id: "e1", first_name: "Ayşe", last_name: "Yılmaz" },
                  firm: FIRM,
                }
              : { ok: false, error: "invalid_credentials" },
          );
        }
        if (fn === "employee_logout") return json({ ok: true });
        return json({ message: "bilinmeyen" }, 404);
      });
      await use(mock);
    },
    { auto: true },
  ],
});

export { expect };
