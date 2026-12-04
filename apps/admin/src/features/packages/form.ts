// Paket formunun saf mantığı: formun kurulması, doğrulama, tablo satırlarına çevirme.
import type { I18nText, Json, TablesInsert } from "@cma/supabase";

/** Kategori kimliği → günlük seçenek sayısı (0 = kategori bu pakette sunulmaz). */
export type RuleCounts = Record<number, number>;

export type PackageForm = {
  name: Record<string, string>;
  description: Record<string, string>;
  /** Kapak görselinin anahtarı (`packages/<anahtar>/<boyut>.webp`). */
  coverPath: string | null;
  rules: RuleCounts;
};

export type FormErrors = { name?: "required" };

/** Stepper sınırları; şemada `option_count between 1 and 10`, 0 kural satırının olmaması demek. */
export const MIN_OPTIONS = 0;
export const MAX_OPTIONS = 10;

type CategoryRef = { id: number };
type PackageLike = {
  name_i18n: Json;
  description_i18n: Json;
  cover_path: string | null;
  package_rules: { category_id: number; option_count: number }[];
};

const perLocale = (locales: readonly string[], value: I18nText = {}) =>
  Object.fromEntries(locales.map((l) => [l, value[l] ?? ""]));

const asText = (v: Json): I18nText =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as I18nText) : {};

export function emptyForm(locales: readonly string[], categories: readonly CategoryRef[]): PackageForm {
  return {
    name: perLocale(locales),
    description: perLocale(locales),
    coverPath: null,
    rules: Object.fromEntries(categories.map((c) => [c.id, 1])),
  };
}

export function formFromPackage(
  pkg: PackageLike,
  locales: readonly string[],
  categories: readonly CategoryRef[],
): PackageForm {
  const counts = new Map(pkg.package_rules.map((r) => [r.category_id, r.option_count]));
  return {
    name: perLocale(locales, asText(pkg.name_i18n)),
    description: perLocale(locales, asText(pkg.description_i18n)),
    coverPath: pkg.cover_path,
    rules: Object.fromEntries(categories.map((c) => [c.id, counts.get(c.id) ?? 0])),
  };
}

export function validateForm(form: PackageForm, defaultLocale: string): FormErrors {
  return form.name[defaultLocale]?.trim() ? {} : { name: "required" };
}

/** Boşlukları kırpar, boş dilleri atar: eksik dil okurken varsayılan dile düşer. */
const compact = (value: Record<string, string>): I18nText =>
  Object.fromEntries(
    Object.entries(value)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v !== ""),
  );

export function packageValues(form: PackageForm) {
  return {
    name_i18n: compact(form.name),
    description_i18n: compact(form.description),
    cover_path: form.coverPath,
  };
}

export function rulesPayload(
  packageId: string,
  rules: RuleCounts,
): { upsert: TablesInsert<"package_rules">[]; remove: number[] } {
  const entries = Object.entries(rules).map(([id, n]) => [Number(id), n] as const);
  return {
    upsert: entries
      .filter(([, n]) => n > 0)
      .map(([category_id, option_count]) => ({
        package_id: packageId,
        category_id,
        option_count,
        // Çalışan her kategoriden bir yemek seçer (#13)
        pick_count: 1,
      })),
    remove: entries.filter(([, n]) => n <= 0).map(([id]) => id),
  };
}

const sameRecord = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => a[k] === b[k]);
};

export const isSameForm = (a: PackageForm, b: PackageForm) =>
  a.coverPath === b.coverPath &&
  sameRecord(a.name, b.name) &&
  sameRecord(a.description, b.description) &&
  sameRecord(a.rules, b.rules);

export type ErrorKey = "inUse" | "forbidden" | "generic";

/** Postgres/PostgREST hatası → `admin.packages.errors.*` anahtarı. */
export function errorKey(error: unknown): ErrorKey {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "23503") return "inUse"; // firms.package_id on delete restrict
  if (code === "42501") return "forbidden";
  return "generic";
}
