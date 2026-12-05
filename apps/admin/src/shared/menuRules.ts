// Paket kuralı → menü uyarısı (#13, #14, #73). Tek saf fonksiyon; haftalık menü ekranı kullanır.
// Önce paketlerde (`checkDay`) ve haftalık menüde (`menuWarnings`) ayrı ayrı yazılmıştı.
//
// Sözleşme:
//   - rules: paketin `package_rules` satırları, çıktıdaki kategori sırasıyla. Kuralı olmayan
//     kategori o pakette sunulmaz (beklenen 0). Paketin hiç kuralı yoksa (henüz yapılandırılmamış)
//     uyarı üretilmez; ekran bunu ayrıca söyler.
//   - items: `menu_items` satırları (gün, kategori, yemek). Aynı gün ve kategoride aynı yemek bir kez sayılır.
//   - days: sayılacak günler, sırasıyla. Kapalı günler verilmez; listede olmayan günün kalemi sayılmaz.
//   - Sonuç: gün → kural sırası → kuralı olmayan kategoriler (o gün ilk görüldükleri sırayla).
//     count < expected → "missing", count > expected → "extra"; eşitse uyarı yok.
import type { Tables } from "@cma/supabase";

export type RuleInput = Pick<Tables<"package_rules">, "category_id" | "option_count">;
export type MenuItemInput = Pick<Tables<"menu_items">, "day" | "category_id" | "dish_id">;

export type MenuWarning = {
  day: string;
  category_id: number;
  kind: "missing" | "extra";
  /** O gün kategorideki farklı yemek sayısı */
  count: number;
  /** Paket kuralındaki seçenek sayısı; kuralı yoksa 0 */
  expected: number;
};

export function menuWarnings(
  rules: readonly RuleInput[],
  items: readonly MenuItemInput[],
  days: readonly string[],
): MenuWarning[] {
  if (rules.length === 0) return [];
  const expected = new Map(rules.map((r) => [r.category_id, r.option_count]));
  const out: MenuWarning[] = [];
  for (const day of days) {
    // Kategori → farklı yemekler; Map ekleme sırasını korur (kuralsız kategorilerin sırası)
    const dishes = new Map<number, Set<string>>();
    for (const it of items) {
      if (it.day !== day) continue;
      const set = dishes.get(it.category_id) ?? new Set<string>();
      set.add(it.dish_id);
      dishes.set(it.category_id, set);
    }
    const order = [...expected.keys(), ...[...dishes.keys()].filter((id) => !expected.has(id))];
    for (const category_id of order) {
      const exp = expected.get(category_id) ?? 0;
      const count = dishes.get(category_id)?.size ?? 0;
      if (count !== exp)
        out.push({ day, category_id, kind: count < exp ? "missing" : "extra", count, expected: exp });
    }
  }
  return out;
}
