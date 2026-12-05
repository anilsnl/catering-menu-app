// Firmalar ekranının saf mantığı (#15): adres (slug), form doğrulaması, QR adresi, hata eşleme.
// Kurallar veritabanında (kontenjan tabanı, kapanış < teslim, slug biçimi); burası yalnızca deneyim.
import type { DbErrorHint } from "@cma/supabase";

export type Domains = { root: string; menuSubdomain: string };

const TR: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  i: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

/** Firma adından adres: `Çağdaş Gıda` → `cagdas-gida`. Sunucu kuralı: `^[a-z0-9][a-z0-9-]{1,60}$`. */
export function slugify(name: string): string {
  return name
    .toLocaleLowerCase("tr")
    .replace(/[çğıiöşüâîû]/g, (c) => TR[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 61)
    .replace(/-+$/, "");
}

export const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;

export type FirmForm = {
  name: string;
  slug: string;
  packageId: string;
  /** Alan metni; sayıya doğrulamada çevrilir. */
  quota: string;
  /** `HH:MM`; boşsa tenant varsayılanı. */
  cutoff: string;
  delivery: string;
  active: boolean;
};

export type FirmErrors = {
  name?: true;
  slug?: true;
  package?: true;
  quota?: "invalid" | "belowActive";
  times?: true;
};

export type FirmValue = {
  name: string;
  slug: string;
  packageId: string;
  quota: number;
  cutoff: string | null;
  delivery: string | null;
  active: boolean;
};

/** Sunucuyla aynı kurallar; kontenjan mevcut aktif çalışan sayısının altına inemez. */
export function validateFirm(
  form: FirmForm,
  { activeCount }: { activeCount: number },
): { ok: true; value: FirmValue } | { ok: false; errors: FirmErrors } {
  const name = form.name.trim();
  const slug = form.slug.trim();
  const quotaText = form.quota.trim();
  const quota = /^\d{1,6}$/.test(quotaText) ? Number(quotaText) : NaN;
  const cutoff = form.cutoff || null;
  const delivery = form.delivery || null;
  const errors: FirmErrors = {};
  if (name.length < 2 || name.length > 120) errors.name = true;
  if (!SLUG.test(slug)) errors.slug = true;
  if (!form.packageId) errors.package = true;
  if (Number.isNaN(quota)) errors.quota = "invalid";
  else if (quota < activeCount) errors.quota = "belowActive";
  if (cutoff && delivery && cutoff >= delivery) errors.times = true;
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { name, slug, packageId: form.packageId, quota, cutoff, delivery, active: form.active },
  };
}

/** Veritabanı satırı (`firms` insert/update). */
export const firmValues = (v: FirmValue) => ({
  name: v.name,
  slug: v.slug,
  package_id: v.packageId,
  quota: v.quota,
  cutoff_time: v.cutoff,
  delivery_time: v.delivery,
  is_active: v.active,
});

/** `menu.<alan-adı>` (tenant.json › domains). */
export const menuHost = (d: Domains) => `${d.menuSubdomain}.${d.root}`;

/** QR'ın gösterdiği giriş adresi: `https://menu.<alan-adı>/<slug>?q=<token>`. */
export const firmLoginUrl = (d: Domains, slug: string, qrToken: string) =>
  `https://${menuHost(d)}/${slug}?${new URLSearchParams({ q: qrToken })}`;

/** Veritabanı saati (`10:30:00`) → `<input type="time">` değeri. */
export const toTimeInput = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

export function quotaUsage(active: number, quota: number): { percent: number; full: boolean } {
  if (quota <= 0) return { percent: 0, full: false };
  return { percent: Math.min(100, Math.round((active / quota) * 100)), full: active >= quota };
}

const E = "admin.firms.errors.";

/** Firmalar ekranının hata ipuçları; her biri `admin.firms.errors.<hint>` metnine eşlenir. */
export const FIRM_HINTS = ["quota_below_active", "firm_not_found"] as const satisfies readonly DbErrorHint[];
const HINTS: ReadonlySet<string> = new Set(FIRM_HINTS);

/** Postgres hatası (`hint`, `code`, kısıt adı) → sözlük anahtarı. */
export function errorKey(error: unknown): string {
  const e = (error ?? {}) as { hint?: string | null; code?: string; message?: string };
  if (e.hint && HINTS.has(e.hint)) return `${E}${e.hint}`;
  const message = e.message ?? "";
  if (e.code === "23505" && message.includes("firms_slug_key")) return `${E}slugTaken`;
  if (e.code === "23514" && message.includes("firms_cutoff_before_delivery"))
    return `${E}cutoffAfterDelivery`;
  if (e.code === "23514" && message.includes("slug")) return `${E}slug`;
  if (e.code === "42501") return `${E}forbidden`;
  return `${E}generic`;
}
