import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  TenantConfigError,
  accentCss,
  loadTenant,
  parseTenant,
  resolveTenantSlug,
  toPublicTenant,
} from "./index.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const raw = () =>
  JSON.parse(readFileSync(join(repoRoot, "tenants/aroma-yemek/tenant.json"), "utf8")) as Record<
    string,
    unknown
  >;

/** Geçici bir repo kökü: tenants/<slug>/tenant.json */
function fakeRepo(tenants: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), "cma-tenant-"));
  for (const [slug, json] of Object.entries(tenants)) {
    mkdirSync(join(root, "tenants", slug), { recursive: true });
    writeFileSync(join(root, "tenants", slug, "tenant.json"), JSON.stringify(json));
  }
  return root;
}

describe("tenant konfigürasyonu", () => {
  it.each(readdirSync(new URL("../../../tenants/", import.meta.url)))("%s geçerli", (slug) => {
    expect(loadTenant(slug, repoRoot).slug).toBe(slug);
  });

  it("varsayılan dil desteklenen diller arasında değilse reddeder", () => {
    expect(() => parseTenant({ ...raw(), i18n: { defaultLocale: "en", locales: ["tr"] } })).toThrow();
  });

  it("bilinmeyen alanı reddeder", () => {
    expect(() => parseTenant({ ...raw(), gizli: "x" })).toThrow();
  });

  it("tekrarlanan dili reddeder", () => {
    expect(() => parseTenant({ ...raw(), i18n: { defaultLocale: "tr", locales: ["tr", "tr"] } })).toThrow(
      /i18n\.locales/,
    );
  });

  it("geçersiz saat dilimini reddeder", () => {
    expect(() => parseTenant({ ...raw(), timezone: "Mars/Olympus" })).toThrow(/timezone/);
  });

  it("tenant klasörü dışına çıkan marka yolunu reddeder", () => {
    const t = raw();
    const brand = { ...(t.brand as object), logo: "../../etc/passwd" };
    expect(() => parseTenant({ ...t, brand })).toThrow(/brand\.logo/);
  });

  it("anonKey alanına secret konmasını reddeder", () => {
    const t = raw();
    const supabase = { ...(t.supabase as object), anonKey: "sb_secret_N7UND0UgjKTVK-Uodkm0Hg" };
    expect(() => parseTenant({ ...t, supabase })).toThrow(/supabase\.anonKey/);
  });

  it("eksik alanda hata mesajı dosyayı ve alan yolunu söyler", () => {
    const t = raw();
    const domains = { ...(t.domains as Record<string, unknown>) };
    delete domains.root;
    const root = fakeRepo({ bozuk: { ...t, slug: "bozuk", domains } });
    let error: unknown;
    try {
      loadTenant("bozuk", root);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(TenantConfigError);
    expect((error as Error).message).toContain("tenants/bozuk/tenant.json");
    expect((error as Error).message).toContain("domains.root");
  });

  it("slug klasör adıyla aynı olmalı", () => {
    const root = fakeRepo({ baska: raw() });
    expect(() => loadTenant("baska", root)).toThrow(/slug/);
  });
});

describe("resolveTenantSlug", () => {
  it("TENANT yoksa ne yapılacağını ve mevcut tenant'ları söyler", () => {
    expect(() => resolveTenantSlug({}, repoRoot)).toThrow(/TENANT.*\n?.*aroma-yemek/s);
  });

  it("bilinmeyen tenant'ı reddeder", () => {
    expect(() => resolveTenantSlug({ TENANT: "yok-boyle" }, repoRoot)).toThrow(/yok-boyle/);
  });

  it("geçerli slug'ı döner", () => {
    expect(resolveTenantSlug({ TENANT: "aroma-yemek" }, repoRoot)).toBe("aroma-yemek");
  });
});

describe("toPublicTenant", () => {
  const pub = toPublicTenant(loadTenant("aroma-yemek", repoRoot));

  it("yalnızca public alanları verir", () => {
    expect(Object.keys(pub).sort()).toEqual([
      "brand",
      "domains",
      "features",
      "i18n",
      "name",
      "supabase",
      "timezone",
    ]);
    expect(Object.keys(pub.supabase).sort()).toEqual(["anonKey", "url"]);
    expect(JSON.stringify(pub)).not.toContain("cloudflare");
    expect(JSON.stringify(pub)).not.toContain("accountId");
  });

  it("özellik anahtarlarını (gizli değil) istemciye verir: co-branding kapatılabilir (#23)", () => {
    expect(pub.features).toEqual({ landing: true, firmPortal: true, coBranding: true, excelImport: true });
    const t = loadTenant("aroma-yemek", repoRoot);
    const off = toPublicTenant({ ...t, features: { ...t.features, coBranding: false } });
    expect(off.features.coBranding).toBe(false);
    // Kopya: istemci nesnesi yapılandırmayı değiştiremez
    off.features.landing = false;
    expect(t.features.landing).toBe(true);
  });

  it("marka dosyalarını /tenant/ altındaki URL'lere çevirir", () => {
    expect(pub.brand.logo).toMatch(/^\/tenant\//);
    expect(pub.brand.favicon).toMatch(/^\/tenant\//);
  });

  it("dosyası olmayan marka görselini vermez", () => {
    const t = loadTenant("aroma-yemek", repoRoot);
    const only = toPublicTenant(t, (rel) => rel === t.brand.favicon);
    expect(only.brand.favicon).toBeDefined();
    expect(only.brand.logo).toBeUndefined();
    expect(only.brand.accent).toBe(t.brand.accent);
  });
});

describe("accentCss", () => {
  it("vurgu rengini, okunur --on-accent ve koyu zeminde okunur --accent-text yazar", () => {
    expect(accentCss("#FFFFFF")).toBe(
      "html:root{--accent:#FFFFFF;--on-accent:#000000;--accent-text:#FFFFFF;--accent-graphic:#FFFFFF}",
    );
    expect(accentCss("#000080")).toMatch(
      /^html:root\{--accent:#000080;--on-accent:#FFFFFF;--accent-text:#[0-9A-F]{6};--accent-graphic:#[0-9A-F]{6}\}$/,
    );
  });
});
