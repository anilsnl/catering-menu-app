// Menü kalemlerinin gün içi sırası ve günler arası taşınması (klavye ile sıralama alternatifi).
import type { IsoDate } from "./week.ts";

export type Placed = { id: string; day: IsoDate; category_id: number; sort: number; dish_id: string };

const bySort = (a: Placed, b: Placed) => a.sort - b.sort || a.id.localeCompare(b.id);

/** Bir günün bir kategorisindeki kalemler, görüntülenen sırayla. */
export const groupOf = <T extends Placed>(items: readonly T[], day: IsoDate, categoryId: number): T[] =>
  items.filter((i) => i.day === day && i.category_id === categoryId).sort(bySort);

/**
 * Kalemi grubunda bir yukarı (-1) ya da aşağı (+1) taşır. Grup 0..n-1 olarak yeniden numaralanır;
 * yalnızca sırası değişen kalemler döner. Kenardaysa `null`.
 */
export function moveWithin(
  items: readonly Placed[],
  id: string,
  dir: -1 | 1,
): { id: string; sort: number }[] | null {
  const item = items.find((i) => i.id === id);
  if (!item) return null;
  const group = groupOf(items, item.day, item.category_id);
  const from = group.findIndex((i) => i.id === id);
  const to = from + dir;
  if (to < 0 || to >= group.length) return null;
  const next = [...group];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next
    .map((i, sort) => ({ id: i.id, sort }))
    .filter((x) => group.find((g) => g.id === x.id)!.sort !== x.sort);
}

/** Aynı yemek o günde yoksa taşınabilir (veritabanında gün başına yemek tekil). */
const canMove = (items: readonly Placed[], item: Placed, day: IsoDate) =>
  day !== item.day && !items.some((i) => i.day === day && i.dish_id === item.dish_id);

/** Kalemi başka güne, o günün aynı kategorisinin sonuna taşır. */
export function moveToDay(
  items: readonly Placed[],
  id: string,
  day: IsoDate,
): { id: string; day: IsoDate; sort: number } | null {
  const item = items.find((i) => i.id === id);
  if (!item || !canMove(items, item, day)) return null;
  const target = groupOf(items, day, item.category_id);
  return { id, day, sort: target.length ? Math.max(...target.map((i) => i.sort)) + 1 : 0 };
}

/** Kalemin taşınabileceği günler (verilen sırayla). */
export function moveTargets(items: readonly Placed[], id: string, days: readonly IsoDate[]): IsoDate[] {
  const item = items.find((i) => i.id === id);
  return item ? days.filter((d) => canMove(items, item, d)) : [];
}
