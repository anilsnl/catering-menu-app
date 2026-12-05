import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
export { accentCss } from "./color.ts";
import { findSecrets } from "./secrets.ts";

export { findSecrets, scanDirForSecrets } from "./secrets.ts";

/** tenant.schema.json ile birebir (schema-sync.test.ts). */
const locale = z.enum(["tr", "en"]);

/** `tenants/<slug>/` altına göre bir dosya yolu; klasörün dışına çıkamaz. */
const tenantFile = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !p.split(/[\\/]/).includes(".."), {
    message: "tenants/<slug>/ altına göre göreli bir yol olmalı (.. ve / ile başlayamaz)",
  });

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const tenantSchema = z
  .object({
    $schema: z.string().optional(),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
    name: z.string().min(2),
    i18n: z
      .object({
        defaultLocale: locale,
        locales: z
          .array(locale)
          .min(1)
          .refine((l) => new Set(l).size === l.length, { message: "aynı dil iki kez yazılmış" }),
      })
      .strict(),
    timezone: z
      .string()
      .refine(isTimeZone, { message: "geçerli bir IANA saat dilimi olmalı, örn. Europe/Istanbul" }),
    domains: z
      .object({
        root: z.string().min(3),
        adminSubdomain: z.string().default("admin"),
        menuSubdomain: z.string().default("menu"),
        www: z.boolean().default(true),
      })
      .strict(),
    brand: z
      .object({
        logo: tenantFile,
        logoDark: tenantFile.optional(),
        favicon: tenantFile,
        ogImage: tenantFile.optional(),
        accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
        /**
         * PWA icons (square PNG): manifest and iOS home screen (#24). Sizes are checked at build time.
         * Without them the app cannot be installed; `tenant:validate --strict` fails.
         */
        appIcons: z
          .object({
            any192: tenantFile,
            any512: tenantFile,
            maskable512: tenantFile,
            appleTouch: tenantFile,
          })
          .strict()
          .optional(),
      })
      .strict(),
    supabase: z
      .object({
        projectRef: z.string(),
        url: z.string(),
        anonKey: z.string().refine((k) => findSecrets(k).length === 0, {
          message:
            "publishable/anon anahtar olmalı; secret ya da service_role anahtarı tenant.json'a yazılmaz",
        }),
        region: z.string().optional(),
      })
      .strict(),
    cloudflare: z.object({ accountId: z.string(), zoneName: z.string().optional() }).strict(),
    features: z
      .object({
        landing: z.boolean().default(true),
        firmPortal: z.boolean().default(true),
        coBranding: z.boolean().default(true),
        excelImport: z.boolean().default(true),
      })
      .strict(),
    defaults: z
      .object({
        cutoffTime: z
          .string()
          .regex(/^[0-2][0-9]:[0-5][0-9]$/)
          .default("10:30"),
        workdays: z.array(z.number().int().min(1).max(7)).default([1, 2, 3, 4, 5]),
      })
      .strict(),
  })
  .strict()
  .refine((t) => t.i18n.locales.includes(t.i18n.defaultLocale), {
    message: "i18n.defaultLocale, i18n.locales içinde olmalı",
    path: ["i18n", "defaultLocale"],
  });

export type TenantConfig = z.infer<typeof tenantSchema>;
export type Locale = z.infer<typeof locale>;

/** Geçersiz ya da eksik tenant yapılandırması. Mesaj dosyayı ve her hatalı alanın yolunu söyler. */
export class TenantConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantConfigError";
  }
}

function formatIssues(source: string, error: z.ZodError): string {
  const lines = error.issues.map((i) => {
    const path = i.path.length ? i.path.join(".") : "(kök)";
    const missing = i.code === "invalid_type" && /received undefined/.test(i.message);
    return `  - ${path}: ${missing ? "zorunlu alan eksik" : i.message}`;
  });
  return `${source} geçersiz:\n${lines.join("\n")}`;
}

export function parseTenant(raw: unknown, source = "tenant.json"): TenantConfig {
  const result = tenantSchema.safeParse(raw);
  if (!result.success) throw new TenantConfigError(formatIssues(source, result.error));
  return result.data;
}

/** Repo kökündeki tenant klasörleri. */
export function listTenants(repoRoot: string): string[] {
  const dir = join(repoRoot, "tenants");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, "tenant.json")))
    .sort();
}

/** `tenants/<slug>/tenant.json` dosyasını okur ve doğrular. */
export function loadTenant(slug: string, repoRoot: string): TenantConfig {
  const source = `tenants/${slug}/tenant.json`;
  const file = join(repoRoot, source);
  if (!existsSync(file)) throw new TenantConfigError(`${source} bulunamadı.`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new TenantConfigError(`${source} geçerli bir JSON değil: ${(e as Error).message}`);
  }
  const tenant = parseTenant(raw, source);
  if (tenant.slug !== slug) {
    throw new TenantConfigError(`${source} geçersiz:\n  - slug: klasör adıyla aynı olmalı ("${slug}")`);
  }
  return tenant;
}

/** Build/dev için hedef tenant: `TENANT` ortam değişkeni. Yoksa ya da bilinmiyorsa anlaşılır hata. */
export function resolveTenantSlug(env: Record<string, string | undefined>, repoRoot: string): string {
  const available = listTenants(repoRoot);
  const list = available.length ? available.join(", ") : "(tenants/ altında hiç tenant yok)";
  const slug = env.TENANT?.trim();
  if (!slug) {
    throw new TenantConfigError(
      `TENANT ortam değişkeni tanımlı değil. Hangi tenant için çalışılacağını belirtin, örn. TENANT=<slug> pnpm build ya da TENANT=<slug> pnpm dev\nMevcut tenant'lar: ${list}`,
    );
  }
  if (!available.includes(slug)) {
    throw new TenantConfigError(
      `TENANT="${slug}" için tenants/${slug}/tenant.json yok.\nMevcut tenant'lar: ${list}`,
    );
  }
  return slug;
}

/** `pnpm-workspace.yaml` bulunan ilk üst klasör. */
export function findRepoRoot(start: string): string {
  let dir = start;
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`Repo kökü bulunamadı (${start} ve üstünde pnpm-workspace.yaml yok)`);
    dir = parent;
  }
  return dir;
}

/** Marka dosyasının istemcideki adresi. Build'de `dist/tenant/...`, dev'de aynı yoldan sunulur. */
export const BRAND_BASE = "/tenant/";
export const brandUrl = (path: string) => BRAND_BASE + path.replace(/\\/g, "/");

/** İstemciye giden alanlar. Gizli olmayan ama istemcinin ihtiyacı olmayan değerler (Cloudflare hesabı, proje ref) dahil değildir. */
export type PublicTenant = {
  name: string;
  i18n: TenantConfig["i18n"];
  timezone: string;
  domains: TenantConfig["domains"];
  /** Dosyası henüz eklenmemiş marka görselleri yer almaz (bkz. `missingBrandFiles`). */
  brand: { logo?: string; logoDark?: string; favicon?: string; ogImage?: string; accent: string };
  supabase: { url: string; anonKey: string };
  /** Özellik anahtarları (gizli değil): ör. `coBranding` kapalıysa menüde firma rozeti çizilmez (#23). */
  features: TenantConfig["features"];
};

/**
 * @param hasFile Marka dosyası var mı (tenant klasörüne göre yol). Varsayılan: hepsi var.
 */
export function toPublicTenant(
  t: TenantConfig,
  hasFile: (rel: string) => boolean = () => true,
): PublicTenant {
  const { logo, logoDark, favicon, ogImage, accent } = t.brand;
  const url = (rel: string | undefined) => (rel && hasFile(rel) ? brandUrl(rel) : undefined);
  const brand: PublicTenant["brand"] = { accent };
  for (const [key, rel] of Object.entries({ logo, logoDark, favicon, ogImage })) {
    const u = url(rel);
    if (u) brand[key as "logo"] = u;
  }
  return {
    name: t.name,
    i18n: { defaultLocale: t.i18n.defaultLocale, locales: [...t.i18n.locales] },
    timezone: t.timezone,
    domains: { ...t.domains },
    brand,
    supabase: { url: t.supabase.url, anonKey: t.supabase.anonKey },
    features: { ...t.features },
  };
}

/** Tenant klasörüne göre marka dosyaları (kopyalanacaklar). */
export function brandFiles(t: TenantConfig): string[] {
  const { logo, logoDark, favicon, ogImage, appIcons } = t.brand;
  const files = [logo, logoDark, favicon, ogImage, ...Object.values(appIcons ?? {})];
  return [...new Set(files.filter((p): p is string => Boolean(p)))];
}

/** Var olmayan marka dosyaları (repo köküne göre yol). */
export function missingBrandFiles(t: TenantConfig, repoRoot: string): string[] {
  return brandFiles(t)
    .map((p) => `tenants/${t.slug}/${p}`)
    .filter((p) => !existsSync(join(repoRoot, p)) || !statSync(join(repoRoot, p)).isFile());
}
