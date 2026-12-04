// Paket kuralı → haftalık menü uyarısı (#13). Saf fonksiyonlar; haftalık menü ekranı (#14) kullanır.
//
// Sözleşme:
//   checkDay(rules, items) → CategoryCheck[]
//   - rules: paketin `package_rules` satırları (yalnızca category_id, option_count gerekir).
//     Kuralı olmayan kategori o pakette sunulmaz (beklenen 0).
//   - items: TEK bir günün `menu_items` satırları (yalnızca category_id, dish_id gerekir).
//   - Sonuç: önce kuralların sırasıyla her kural kategorisi, sonra kuralı olmayan ama menüde yemeği
//     olan kategoriler (ilk görüldükleri sırayla). Aynı yemek bir kategoride bir kez sayılır.
//   - delta = actual − expected: negatif → eksik ("missing"), pozitif → fazla ("extra"), 0 → "ok".
//   dayIsComplete(checks) → hiç eksik/fazla yoksa true.
import type { Tables } from "@cma/supabase";

export type RuleInput = Pick<Tables<"package_rules">, "category_id" | "option_count">;
export type MenuItemInput = Pick<Tables<"menu_items">, "category_id" | "dish_id">;

export type RuleStatus = "ok" | "missing" | "extra";

export type CategoryCheck = {
  categoryId: number;
  /** Paket kuralındaki seçenek sayısı; kuralı yoksa 0. */
  expected: number;
  /** O gün menüdeki farklı yemek sayısı. */
  actual: number;
  /** actual − expected */
  delta: number;
  status: RuleStatus;
};

const statusOf = (delta: number): RuleStatus => (delta < 0 ? "missing" : delta > 0 ? "extra" : "ok");

/** Bir günün menüsünü paket kurallarıyla karşılaştırır: kategori bazında eksik/fazla. */
export function checkDay(rules: readonly RuleInput[], items: readonly MenuItemInput[]): CategoryCheck[] {
  const dishes = new Map<number, Set<string>>();
  for (const it of items) {
    const set = dishes.get(it.category_id) ?? new Set<string>();
    set.add(it.dish_id);
    dishes.set(it.category_id, set);
  }
  const expected = new Map<number, number>();
  for (const r of rules) expected.set(r.category_id, r.option_count);

  const order = [...expected.keys(), ...[...dishes.keys()].filter((id) => !expected.has(id))];
  return order.map((categoryId) => {
    const exp = expected.get(categoryId) ?? 0;
    const actual = dishes.get(categoryId)?.size ?? 0;
    const delta = actual - exp;
    return { categoryId, expected: exp, actual, delta, status: statusOf(delta) };
  });
}

/** Günde hiç eksik ya da fazla kategori yoksa true. */
export const dayIsComplete = (checks: readonly CategoryCheck[]) => checks.every((c) => c.status === "ok");

/** Kart özeti: günlük toplam seçenek sayısı. */
export const totalOptions = (rules: readonly RuleInput[]) =>
  rules.reduce((sum, r) => sum + Math.max(0, r.option_count), 0);

/** Kart özeti: pakette sunulan kategori sayısı. */
export const offeredCategoryCount = (rules: readonly RuleInput[]) =>
  rules.filter((r) => r.option_count > 0).length;
