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
/** 1×1 PNG (görsel taklidi). */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
export const FIRM = { name: "Aksoy Lojistik", slug: "aksoy", logo_path: null };

/** Taklit sunucunun davranışı testte değiştirilebilir. */
/** Tenant saat dilimindeki bugün (uygulamayla aynı hesap). */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

export const CATEGORIES = [
  { id: 1, key: "soup", name_i18n: { tr: "Çorba", en: "Soup" }, option_count: 2, pick_count: 1 },
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek", en: "Main course" }, option_count: 3, pick_count: 1 },
  { id: 3, key: "side", name_i18n: { tr: "Yardımcı", en: "Side" }, option_count: 2, pick_count: 1 },
  {
    id: 4,
    key: "dessert",
    name_i18n: { tr: "Tatlı / meyve", en: "Dessert / fruit" },
    option_count: 2,
    pick_count: 1,
  },
];
const DISHES: [number, string, string[], string[]][] = [
  [1, "Mercimek çorbası", ["vegetarian"], []],
  [1, "Tarhana çorbası", ["vegetarian"], ["gluten", "milk"]],
  [2, "Hünkâr beğendi", [], ["milk", "gluten"]],
  [2, "Fırında levrek", [], ["fish"]],
  [2, "Nohut yemeği", ["vegan"], []],
  [3, "Pirinç pilavı", ["vegetarian"], []],
  [3, "Mevsim salata", ["vegan"], []],
  [4, "Kazandibi", [], ["milk"]],
  [4, "Mevsim meyvesi", ["vegan"], []],
];
/** Gün + yemek sırası → yemek kimliği (`<gün>-<n>`). */
export const dishId = (day: string, n: number) => `${day}-${n}`;
export const dishName = (n: number) => DISHES[n]![1];

/** Bu haftanın 7 günü: geçmiş günlerin kapanışı geçmiş, bugün 2 saat sonra, sonraki günler o gün. */
export function buildWeek(selections: Map<string, Map<number, string>>) {
  const start = monday(today());
  const now = Date.now();
  return {
    ok: true,
    week_start: start,
    categories: CATEGORIES,
    days: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i);
      const deadline =
        day < today()
          ? new Date(now - 3600_000)
          : day === today()
            ? new Date(now + 2 * 3600_000)
            : new Date(`${day}T07:30:00Z`);
      return {
        day,
        is_open: true,
        deadline: deadline.toISOString(),
        items: DISHES.map(([category_id, name, tags, allergens], n) => ({
          category_id,
          dish: {
            id: dishId(day, n),
            name_i18n: { tr: name },
            description_i18n: { tr: `${name} açıklaması` },
            image_path: n === 0 ? "abc123" : null,
            tags,
            allergens,
          },
        })),
        selections: [...(selections.get(day) ?? new Map()).entries()].map(([category_id, dish_id]) => ({
          category_id,
          dish_id,
        })),
        removed_selections: [],
      };
    }),
  };
}
export const yesterday = () => addDays(today(), -1);

export type Mock = {
  calls: { fn: string; args: Record<string, unknown>; headers: Record<string, string> }[];
  /** `employee_login` yanıtı; varsayılan: Yılmaz / 4521 doğru, diğerleri invalid_credentials. */
  login?: (args: Record<string, unknown>) => unknown;
  firmInactive?: boolean;
  /** Kaydedilmiş seçimler: gün → kategori → yemek. */
  selections: Map<string, Map<number, string>>;
  /** Verilirse employee_select bu hatayı döner. */
  selectError?: string;
  /** Storage görsel istekleri. */
  images: string[];
};

export const test = base.extend<{ mock: Mock; cspViolations: string[] }>({
  cspViolations: [
    async ({ page }, use) => {
      const violations = await enforceCsp(
        page,
        `http://127.0.0.1:${process.env.E2E_PORT ?? 5181}`,
        HEADERS_FILE,
      );
      await use(violations);
      expect(violations, "CSP ihlali").toEqual([]);
    },
    { auto: true },
  ],
  mock: [
    async ({ page }, use) => {
      const mock: Mock = { calls: [], selections: new Map(), images: [] };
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
        if (url.pathname.startsWith("/storage/v1/object/public/")) {
          mock.images.push(url.pathname);
          return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
        }
        if (fn === "employee_week")
          return json(
            args.p_token === "oturum-token"
              ? buildWeek(mock.selections)
              : { ok: false, error: "session_invalid" },
          );
        if (fn === "employee_select") {
          if (mock.selectError) return json({ ok: false, error: mock.selectError });
          const day = String(args.p_day);
          const week = buildWeek(mock.selections);
          const d = week.days.find((x) => x.day === day);
          if (!d) return json({ ok: false, error: "not_open_yet" });
          if (new Date(d.deadline).getTime() <= Date.now())
            return json({ ok: false, error: "cutoff_passed" });
          const byCat = mock.selections.get(day) ?? new Map<number, string>();
          if (args.p_dish_id === null) byCat.delete(Number(args.p_category_id));
          else byCat.set(Number(args.p_category_id), String(args.p_dish_id));
          mock.selections.set(day, byCat);
          return json({ ok: true });
        }
        return json({ message: "bilinmeyen" }, 404);
      });
      await use(mock);
    },
    { auto: true },
  ],
});

/** Giriş yapılmış oturumu sekme deposuna yazar. */
export async function signedIn(page: import("@playwright/test").Page) {
  const session = {
    token: "oturum-token",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    firstName: "Ayşe",
    firm: FIRM,
  };
  await page.addInitScript((v) => sessionStorage.setItem("cma.session.aksoy", v), JSON.stringify(session));
}

export { expect };
