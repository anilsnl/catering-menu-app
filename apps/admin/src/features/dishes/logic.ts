// Yemek kütüphanesinin saf mantığı (#12): arama, süzme, son menü etiketi, form doğrulama.
// Kırpma ve görsel işleme ortak modülde: `apps/admin/src/shared/images` (#73).
// Tarayıcıya ve tenant'a bağlı değildir; Vitest ile sınanır (logic.test.ts).

/** AB'nin 14 alerjeni; etiketleri `menu.allergens.*` sözlüğünde. */
export const ALLERGENS = [
  "gluten",
  "crustaceans",
  "eggs",
  "fish",
  "peanuts",
  "soy",
  "milk",
  "nuts",
  "celery",
  "mustard",
  "sesame",
  "sulphites",
  "lupin",
  "molluscs",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** Veritabanındaki `dishes.tags` kısıtıyla aynı; etiketleri `menu.tags.*` sözlüğünde. */
export const TAGS = ["vegetarian", "vegan", "gluten_free", "spicy"] as const;
export type Tag = (typeof TAGS)[number];

export type I18nValue = Partial<Record<string, string>>;

export type DishRow = {
  id: string;
  category_id: number;
  name_i18n: I18nValue;
  description_i18n: I18nValue;
  allergens: string[];
  tags: string[];
  image_path: string | null;
  is_active: boolean;
};

export type Category = { id: number; key: string; name_i18n: I18nValue; sort: number };

// ---------------------------------------------------------------------------
// Arama
// ---------------------------------------------------------------------------

/**
 * Arama anahtarı: aksanlar ve Türkçe harfler ASCII'ye iner, küçük harf, tek boşluk.
 * "Sütlaç" → "sutlac", "ŞİŞ" → "sis", "ılık" → "ilik".
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // ç ş ğ ö ü â ve İ'nin noktası
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sorgunun her kelimesi yemeğin (herhangi bir dildeki) adında geçiyorsa eşleşir. */
export function matchesQuery(dish: Pick<DishRow, "name_i18n">, query: string): boolean {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeSearch(Object.values(dish.name_i18n).filter(Boolean).join(" "));
  return words.every((w) => haystack.includes(w));
}

export function filterDishes<T extends DishRow>(
  dishes: readonly T[],
  { categoryId, query }: { categoryId: number | null; query: string },
): T[] {
  return dishes.filter(
    (d) => (categoryId === null || d.category_id === categoryId) && matchesQuery(d, query),
  );
}

/** Pasif yemekler listede ayrı bölümde gösterilir. */
export function splitByStatus<T extends Pick<DishRow, "is_active">>(dishes: readonly T[]) {
  return { active: dishes.filter((d) => d.is_active), inactive: dishes.filter((d) => !d.is_active) };
}

// ---------------------------------------------------------------------------
// Son menü
// ---------------------------------------------------------------------------

const utcDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** `YYYY-MM-DD` iki gün arasındaki fark (to − from), saat diliminden bağımsız. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / 86_400_000);
}

/** Kartın "son menü" bilgisi: iki hafta içi göreli ("dün", "3 gün sonra"), ötesi kısa tarih. */
export function lastUsedLabel(lastDay: string, today: string, lang: string): string {
  const diff = daysBetween(today, lastDay);
  if (Math.abs(diff) <= 13) {
    // "bugün", "dün", "yarın"; ötesi sayıyla ("evvelsi gün" yerine "2 gün önce")
    const numeric = Math.abs(diff) <= 1 ? "auto" : "always";
    return new Intl.RelativeTimeFormat(lang, { numeric }).format(diff, "day");
  }
  const sameYear = lastDay.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(utcDay(lastDay)));
}

/** Verilen saat diliminde bugünün tarihi (`YYYY-MM-DD`). */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------

/** Boş dilleri atar, değerleri kırpar: `{tr: " Pilav ", en: ""}` → `{tr: "Pilav"}`. */
export function cleanI18n(value: I18nValue): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value)
      .map(([k, v]) => [k, (v ?? "").trim()] as const)
      .filter(([, v]) => v !== ""),
  );
}

export type DishErrors = Partial<Record<"name" | "category", "required">>;

/** Zorunlu: varsayılan dilde ad ve kategori. Diğer diller isteğe bağlı (varsayılana düşer). */
export function validateDish(
  { name, categoryId }: { name: I18nValue; categoryId: number | null },
  defaultLocale: string,
): DishErrors {
  const errors: DishErrors = {};
  if (!(name[defaultLocale] ?? "").trim()) errors.name = "required";
  if (categoryId === null) errors.category = "required";
  return errors;
}

// ---------------------------------------------------------------------------
// Deactivation: upcoming menus (#80)
// ---------------------------------------------------------------------------

/** A `dish_future_usage` row: one package menu day, today or later, that contains the dish. */
export type FutureUsage = {
  day: string;
  package_id: string;
  package_name_i18n: unknown;
  published: boolean;
  /** Published day past its menu cut-off; the server never changes it. */
  locked: boolean;
  /** Employee choices of this dish on that day, across the firms on the package. */
  selections: number;
};

/** Result of `deactivate_dish`. */
export type DeactivateResult = { removed_items: number; removed_selections: number; kept_locked: number };

/**
 * Totals shown in the dialog. "Remove" only touches unlocked days, and only deletes the choices of published days:
 * a draft day keeps its choices until the week is published again (#151).
 */
export function usageSummary(rows: readonly FutureUsage[]) {
  const open = rows.filter((r) => !r.locked);
  const sum = (list: readonly FutureUsage[]) => list.reduce((n, r) => n + r.selections, 0);
  return {
    rows: rows.length,
    selections: sum(rows),
    locked: rows.length - open.length,
    removable: open.length,
    removableSelections: sum(open.filter((r) => r.published)),
  };
}

type T = (key: string, options?: Record<string, unknown>) => string;

/**
 * Announcement of the outcome, e.g. "Rice pudding deactivated. Removed 3 menu rows and 2 employee choices;
 * 1 locked day was left unchanged." Templates and plurals live in the dictionary
 * (`admin.dishes.deactivate.result.*`).
 */
export function deactivationMessage(t: T, dish: string, remove: boolean, r: DeactivateResult): string {
  const k = (key: string, o?: Record<string, unknown>) => t(`admin.dishes.deactivate.result.${key}`, o);
  if (!remove) return k("kept", { dish });
  const items = k("items", { count: r.removed_items });
  const detail = !r.removed_items
    ? k("nothingRemoved")
    : r.removed_selections
      ? k("removed", { items, selections: k("selections", { count: r.removed_selections }) })
      : k("removedItems", { items });
  return r.kept_locked
    ? k("sentence", { dish, detail, locked: k("locked", { count: r.kept_locked }) })
    : k("sentenceShort", { dish, detail });
}
