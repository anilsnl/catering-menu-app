// Firmalar (#15) ve QR afişi (#77) testlerinin Supabase taklidi. Sonra kaydedilen route önce eşleşir;
// bu kayıtlar fixtures.ts'teki genel taklidin önüne geçer.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomFirmCode } from "@cma/supabase/firm-code";
import type { Page, Route } from "@playwright/test";
import { PEOPLE, SUPABASE } from "./fixtures.ts";

const tenant = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
) as { domains: { root: string; menuSubdomain?: string } };
/** `menu.<alan-adı>` tenant.json'dan (kodda domain sabitlenmez). */
export const MENU_HOST = `${tenant.domains.menuSubdomain ?? "menu"}.${tenant.domains.root}`;

export const F = {
  aksoy: "00000000-0000-0000-0000-00000000f001",
  nova: "00000000-0000-0000-0000-00000000f003",
  doga: "00000000-0000-0000-0000-00000000f005",
};
export const P = {
  standart: "00000000-0000-0000-0000-00000000a001",
  premium: "00000000-0000-0000-0000-00000000a002",
};

export type FirmRow = {
  id: string;
  name: string;
  slug: string;
  package_id: string;
  quota: number;
  cutoff_time: string | null;
  delivery_time: string | null;
  logo_path: string | null;
  qr_token: string;
  short_code: string;
  is_active: boolean;
};

export const QR_AKSOY = "0123456789abcdef0123456789abcdef";

export const firmRows = (): FirmRow[] => [
  {
    id: F.aksoy,
    name: "Aksoy Lojistik",
    slug: "aksoy-lojistik",
    package_id: P.standart,
    quota: 200,
    cutoff_time: null,
    delivery_time: "12:00:00",
    logo_path: null,
    qr_token: QR_AKSOY,
    short_code: "7Q4X9M",
    is_active: true,
  },
  {
    id: F.doga,
    name: "Doğa Ambalaj",
    slug: "doga-ambalaj",
    package_id: P.standart,
    quota: 100,
    cutoff_time: null,
    delivery_time: null,
    logo_path: null,
    qr_token: "fedcba9876543210fedcba9876543210",
    short_code: "D0GA12",
    is_active: false,
  },
  {
    id: F.nova,
    name: "Nova Yazılım",
    slug: "nova-yazilim",
    package_id: P.premium,
    quota: 70,
    cutoff_time: "11:00:00",
    delivery_time: "12:30:00",
    logo_path: null,
    qr_token: "11112222333344445555666677778888",
    short_code: "N0VA34",
    is_active: true,
  },
];

const PACKAGES = [
  { id: P.standart, name_i18n: { tr: "Standart", en: "Standard" } },
  { id: P.premium, name_i18n: { tr: "Premium", en: "Premium" } },
];

/** Firma → aktif çalışan. */
const ACTIVE: Record<string, number> = { [F.aksoy]: 184, [F.nova]: 62, [F.doga]: 3 };

const ADMINS = [
  {
    user_id: PEOPLE.admin.id,
    email: PEOPLE.admin.email,
    full_name: PEOPLE.admin.full_name,
    role: "catering_admin",
    firm_ids: [],
    created_at: "2026-11-01T08:00:00Z",
    last_sign_in_at: "2026-12-04T07:30:00Z",
    pending: false,
  },
  {
    user_id: "00000000-0000-0000-0000-0000000000b2",
    email: "serap@aksoy.test",
    full_name: "Serap Aksoy",
    role: "firm_admin",
    firm_ids: [F.aksoy],
    created_at: "2026-11-01T08:00:00Z",
    last_sign_in_at: "2026-12-02T12:15:00Z",
    pending: false,
  },
  {
    user_id: "00000000-0000-0000-0000-0000000000b3",
    email: "kerem@nova.test",
    full_name: "Kerem Tan",
    role: "firm_admin",
    firm_ids: [F.nova],
    created_at: "2026-11-01T08:00:00Z",
    last_sign_in_at: null,
    pending: true,
  },
];

const wantsObject = (route: Route) =>
  (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");

/** PostgREST `id=eq.<id>` süzgeci. */
const eqId = (url: URL) => url.searchParams.get("id")?.replace(/^eq\./, "") ?? null;

export type FirmsMock = {
  firms: FirmRow[];
  writes: { method: string; body: Record<string, unknown>; id: string | null }[];
  rotations: string[];
  rpc: { fn: string; body: Record<string, unknown> }[];
  /** Sunucunun bildiği aktif çalışan sayısı (kontenjan tabanı); yarış senaryosu için değiştirilebilir. */
  serverActive: Record<string, number>;
};

/** Catering yöneticisinin Firmalar ekranı ve firma yetkilisinin afiş sayfası için sunucu taklidi. */
export async function mockFirms(page: Page, opts: { visibleTo?: string[] } = {}): Promise<FirmsMock> {
  const mock: FirmsMock = {
    firms: firmRows(),
    writes: [],
    rotations: [],
    rpc: [],
    serverActive: { ...ACTIVE },
  };
  const visible = () =>
    opts.visibleTo ? mock.firms.filter((f) => opts.visibleTo!.includes(f.id)) : mock.firms;

  await page.route(`${SUPABASE}/rest/v1/firms*`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const id = eqId(url);
    if (req.method() === "GET") {
      // RLS taklidi: firma yetkilisi yalnızca kendi firmalarını görür
      const rows = visible()
        .filter((f) => !id || f.id === id)
        .sort((a, b) => a.name.localeCompare(b.name, "tr"));
      if (wantsObject(route))
        return rows[0] ? route.fulfill({ json: rows[0] }) : route.fulfill({ status: 406, json: {} });
      return route.fulfill({ json: rows });
    }
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    mock.writes.push({ method: req.method(), body, id });
    if (req.method() === "POST") {
      if (mock.firms.some((f) => f.slug === body.slug))
        return route.fulfill({
          status: 409,
          json: { code: "23505", message: 'duplicate key value violates unique constraint "firms_slug_key"' },
        });
      const row: FirmRow = {
        id: "00000000-0000-0000-0000-00000000f0aa",
        logo_path: null,
        qr_token: "aaaabbbbccccddddeeeeffff00001111",
        short_code: "K2P8RT",
        ...(body as Omit<FirmRow, "id" | "logo_path" | "qr_token" | "short_code">),
      };
      mock.firms.push(row);
      return route.fulfill({ status: 201, json: row });
    }
    if (req.method() === "PATCH") {
      const firm = mock.firms.find((f) => f.id === id);
      if (!firm) return route.fulfill({ status: 406, json: {} });
      if (typeof body.quota === "number" && body.quota < (mock.serverActive[firm.id] ?? 0))
        return route.fulfill({
          status: 400,
          json: { code: "P0001", message: "Kontenjan", hint: "quota_below_active", details: null },
        });
      Object.assign(firm, body);
      return route.fulfill({ json: firm });
    }
    return route.fulfill({ status: 405, json: {} });
  });

  await page.route(`${SUPABASE}/rest/v1/packages*`, (route) => route.fulfill({ json: PACKAGES }));
  await page.route(`${SUPABASE}/rest/v1/tenant_settings*`, (route) =>
    wantsObject(route)
      ? route.fulfill({ json: { default_cutoff_time: "10:30:00" } })
      : route.fulfill({ json: [{ default_cutoff_time: "10:30:00" }] }),
  );
  // Pasif firmanın aktif çalışan sayısı: HEAD + count=exact
  await page.route(`${SUPABASE}/rest/v1/employees*`, (route) => {
    const url = new URL(route.request().url());
    const firm = url.searchParams.get("firm_id")?.replace(/^eq\./, "") ?? "";
    const n = ACTIVE[firm] ?? 0;
    return route.fulfill({
      status: 200,
      headers: {
        "content-range": `*/${n}`,
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "content-range",
      },
      body: "",
    });
  });

  await page.route(`${SUPABASE}/rest/v1/rpc/*`, async (route) => {
    const req = route.request();
    const fn = new URL(req.url()).pathname.split("/").pop() ?? "";
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    mock.rpc.push({ fn, body });
    if (fn === "firm_participation")
      return route.fulfill({
        json: mock.firms
          .filter((f) => f.is_active)
          .map((f) => ({
            firm_id: f.id,
            selected_employees: 0,
            active_employees: ACTIVE[f.id] ?? 0,
            deadline: "2026-12-04T07:30:00Z",
          })),
      });
    if (fn === "admin_users") return route.fulfill({ json: ADMINS });
    if (fn === "rotate_firm_qr") {
      const firm = mock.firms.find((f) => f.id === body.p_firm_id);
      if (!firm)
        return route.fulfill({ status: 400, json: { code: "P0001", hint: "firm_not_found", message: "x" } });
      mock.rotations.push(firm.id);
      firm.qr_token = "99998888777766665555444433332222";
      firm.short_code = randomFirmCode();
      return route.fulfill({ json: { qr_token: firm.qr_token, short_code: firm.short_code } });
    }
    if (fn === "grant_admin") return route.fulfill({ json: { status: "invite_required" } });
    return route.fulfill({ status: 404, json: { message: "yok" } });
  });
  await page.route(`${SUPABASE}/functions/v1/invite-user`, (route) =>
    route.fulfill({ status: 201, json: { user_id: "00000000-0000-0000-0000-0000000000d1" } }),
  );
  return mock;
}
