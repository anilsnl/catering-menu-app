// Yemek kütüphanesinin saf mantığı (#12): arama, süzme, son menü etiketi, form doğrulama, kırpma.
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
// Görsel
// ---------------------------------------------------------------------------

/** Kırpma: `zoom` ≥ 1; `x`, `y` karenin boşluk içindeki konumu (0 sol/üst, 1 sağ/alt). */
export type Crop = { zoom: number; x: number; y: number };
export const DEFAULT_CROP: Crop = { zoom: 1, x: 0.5, y: 0.5 };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Kaynak görselde kare kırpma alanı (piksel). */
export function cropRect(width: number, height: number, crop: Crop) {
  const side = Math.round(Math.min(width, height) / Math.max(1, crop.zoom));
  return {
    sx: Math.round((width - side) * clamp(crop.x, 0, 1)),
    sy: Math.round((height - side) * clamp(crop.y, 0, 1)),
    side,
  };
}

export function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
