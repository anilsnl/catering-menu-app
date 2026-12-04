// Paket kuralına göre gün bazında eksik/fazla kategori uyarıları.
// Not: #13 (Paketler) aynı hesabı `features/packages/rules.ts` içinde yazıyor; iki dal birleşince
// tek fonksiyona indirilecek. Girdi: paket kuralları (`package_rules`) + günün kalemleri.
import type { IsoDate } from "./week.ts";

export type PackageRule = { category_id: number; option_count: number };

export type MenuWarning = {
  day: IsoDate;
  category_id: number;
  kind: "missing" | "extra";
  count: number;
  expected: number;
};

/**
 * @param rules Kategori sırasına göre sıralı kurallar
 * @param items Haftanın kalemleri (gün + kategori)
 * @param openDays Açık servis günleri, sıralı; kapalı günler sayılmaz
 */
export function menuWarnings(
  rules: readonly PackageRule[],
  items: readonly { day: IsoDate; category_id: number }[],
  openDays: readonly IsoDate[],
): MenuWarning[] {
  if (rules.length === 0) return [];
  const expected = new Map(rules.map((r) => [r.category_id, r.option_count]));
  const out: MenuWarning[] = [];
  for (const day of openDays) {
    const counts = new Map<number, number>();
    for (const i of items) if (i.day === day) counts.set(i.category_id, (counts.get(i.category_id) ?? 0) + 1);
    for (const r of rules) {
      const count = counts.get(r.category_id) ?? 0;
      if (count !== r.option_count) {
        out.push({
          day,
          category_id: r.category_id,
          kind: count < r.option_count ? "missing" : "extra",
          count,
          expected: r.option_count,
        });
      }
    }
    for (const [category_id, count] of counts) {
      if (!expected.has(category_id)) out.push({ day, category_id, kind: "extra", count, expected: 0 });
    }
  }
  return out;
}
