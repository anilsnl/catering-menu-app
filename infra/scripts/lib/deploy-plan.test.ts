import { describe, expect, it } from "vitest";
import { planOutputs, resolvePlan, type PlanInput, type PlanSource } from "./deploy-plan.ts";
import type { TenantConfig } from "./tenant.ts";

function tenant(slug: string, over: Partial<TenantConfig> = {}): TenantConfig {
  return {
    slug,
    name: "Örnek",
    i18n: { defaultLocale: "tr", locales: ["tr", "en"] },
    timezone: "Europe/Istanbul",
    domains: { root: `${slug}.test`, adminSubdomain: "admin", menuSubdomain: "menu", www: true },
    brand: { logo: "assets/logo.svg", favicon: "assets/favicon.png", accent: "#FF9F0A" },
    supabase: {
      projectRef: "abcdefghijklmnopqrst",
      url: "https://abcdefghijklmnopqrst.supabase.co",
      anonKey: "x",
    },
    cloudflare: { accountId: "0123456789abcdef0123456789abcdef" },
    features: { landing: true, firmPortal: true, coBranding: true, excelImport: true },
    defaults: { cutoffTime: "10:30", workdays: [1, 2, 3, 4, 5] },
    ...over,
  };
}

const tenants: Record<string, TenantConfig> = {
  "ornek-yemek": tenant("ornek-yemek"),
  landingsiz: tenant("landingsiz", {
    features: { landing: false, firmPortal: true, coBranding: true, excelImport: true },
  }),
  hesapsiz: tenant("hesapsiz", { cloudflare: { accountId: "TODO" } }),
};
const source: PlanSource = {
  tenants: Object.keys(tenants),
  load: (slug) => {
    if (!tenants[slug]) throw new Error("yüklenmemeli");
    return tenants[slug];
  },
};

const dispatch = (over: Partial<PlanInput> = {}): PlanInput => ({
  event: "workflow_dispatch",
  ref: "refs/heads/main",
  tenant: "ornek-yemek",
  targets: "db,functions,landing,admin,menu",
  dryRun: "false",
  ...over,
});

describe("resolvePlan", () => {
  it("varsayılan: bütün hedefler", () => {
    const plan = resolvePlan(dispatch(), source);
    expect(plan).toMatchObject({
      tenant: "ornek-yemek",
      targets: ["db", "functions", "landing", "admin", "menu"],
      sites: ["landing", "admin", "menu"],
      dryRun: false,
    });
  });

  it("yalnızca landing: veritabanı, fonksiyonlar ve diğer siteler dokunulmaz", () => {
    const out = planOutputs(resolvePlan(dispatch({ targets: "landing" }), source), tenants["ornek-yemek"]!);
    expect(out).toMatchObject({
      db: "false",
      functions: "false",
      landing: "true",
      admin: "false",
      menu: "false",
    });
    expect(JSON.parse(out.sites!)).toEqual(["landing"]);
  });

  it("boşluk, büyük harf ve tekrarları tolere eder; sırayı sabitler", () => {
    expect(resolvePlan(dispatch({ targets: " Menu , DB menu" }), source).targets).toEqual(["db", "menu"]);
  });

  it("bilinmeyen ya da boş hedefi reddeder", () => {
    expect(() => resolvePlan(dispatch({ targets: "db,site" }), source)).toThrow(
      /site.*db, functions, landing, admin, menu/,
    );
    expect(() => resolvePlan(dispatch({ targets: " , " }), source)).toThrow(/en az bir hedef/);
  });

  it("bilinmeyen tenant'ı reddeder, geçersiz slug'ı yüklemeye bile çalışmaz", () => {
    expect(() => resolvePlan(dispatch({ tenant: "baska" }), source)).toThrow(/baska.*ornek-yemek/);
    expect(() => resolvePlan(dispatch({ tenant: "../x" }), source)).toThrow(/geçersiz/);
  });

  it("repository_dispatch (Yayınla): yalnızca landing, dry run değil, tenant payload'dan", () => {
    const plan = resolvePlan(
      {
        event: "repository_dispatch",
        action: "publish-landing",
        ref: "refs/heads/main",
        payloadTenant: "ornek-yemek",
        targets: "db",
        dryRun: "true",
      },
      source,
    );
    expect(plan).toMatchObject({ tenant: "ornek-yemek", targets: ["landing"], dryRun: false });
  });

  it("başka repository_dispatch olayını ve başka tetikleyiciyi reddeder", () => {
    expect(() =>
      resolvePlan(
        {
          event: "repository_dispatch",
          action: "deploy-all",
          ref: "refs/heads/main",
          payloadTenant: "ornek-yemek",
        },
        source,
      ),
    ).toThrow(/publish-landing/);
    expect(() => resolvePlan({ event: "push", ref: "refs/heads/main" }, source)).toThrow(/push/);
  });

  it("landing'i kapalı tenant'ta landing'i atlar; yalnızca landing istenirse reddeder", () => {
    expect(resolvePlan(dispatch({ tenant: "landingsiz" }), source).targets).toEqual([
      "db",
      "functions",
      "admin",
      "menu",
    ]);
    expect(() => resolvePlan(dispatch({ tenant: "landingsiz", targets: "landing" }), source)).toThrow(
      /features\.landing/,
    );
  });

  it("site deploy'u için Cloudflare hesap ID'si ister; yalnızca db için istemez", () => {
    expect(() => resolvePlan(dispatch({ tenant: "hesapsiz" }), source)).toThrow(/cloudflare\.accountId/);
    expect(resolvePlan(dispatch({ tenant: "hesapsiz", targets: "db,functions" }), source).sites).toEqual([]);
  });

  it("main dışındaki daldan yalnızca dry run'a izin verir", () => {
    expect(() => resolvePlan(dispatch({ ref: "refs/heads/deneme" }), source)).toThrow(/main/);
    expect(resolvePlan(dispatch({ ref: "refs/heads/deneme", dryRun: "true" }), source).dryRun).toBe(true);
  });
});

describe("planOutputs", () => {
  it("adresleri ve hesap ID'sini verir", () => {
    const out = planOutputs(resolvePlan(dispatch(), source), tenants["ornek-yemek"]!);
    expect(out).toMatchObject({
      tenant: "ornek-yemek",
      dry_run: "false",
      account_id: "0123456789abcdef0123456789abcdef",
      landing_url: "https://ornek-yemek.test",
      admin_url: "https://admin.ornek-yemek.test",
      menu_url: "https://menu.ornek-yemek.test",
    });
  });
});
