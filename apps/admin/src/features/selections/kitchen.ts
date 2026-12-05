// Mutfak dökümü (#18): sayfa 1 yemek × firma matrisi, sayfa 2+ firma bazında paketleme listesi.
// Veri `print_portions` ve `print_selections`'tan; sıralama (teslim → soyad) sunucuda.
import type { I18nText } from "@cma/i18n";
import type { Category, PrintFirm, PrintPortion, PrintSelection } from "./types.ts";

export type MatrixFirm = { id: string; name: string; boxes: number };
export type MatrixRow = { dishId: string; name: string; allergens: string[]; total: number; cells: number[] };
export type MatrixCategory = {
  id: number;
  key: string;
  name: string;
  total: number;
  cells: number[];
  rows: MatrixRow[];
};
export type Matrix = { firms: MatrixFirm[]; total: number; categories: MatrixCategory[] };

type Text = (v: I18nText) => string;

const sortedCategories = (categories: readonly Category[]) =>
  [...categories].sort((a, b) => a.sort - b.sort || a.id - b.id);

/**
 * Firma sütunları verilen sırada (teslim sırası); kapsam dışı firmanın satırı alınmaz, kutusu
 * olmayan (o gün kimse seçmemiş) firma sütun olmaz.
 */
export function buildMatrix(
  portions: readonly PrintPortion[],
  allFirms: readonly MatrixFirm[],
  categories: readonly Category[],
  text: Text,
  locale = "tr",
): Matrix {
  const firms = allFirms.filter((f) => f.boxes > 0);
  const col = new Map(firms.map((f, i) => [f.id, i]));
  const zeros = () => firms.map(() => 0);
  const out = sortedCategories(categories)
    .map((c) => {
      const byDish = new Map<string, MatrixRow>();
      for (const p of portions) {
        const i = col.get(p.firm_id);
        if (p.category_id !== c.id || i === undefined) continue;
        let row = byDish.get(p.dish_id);
        if (!row) {
          row = {
            dishId: p.dish_id,
            name: text(p.dish_name_i18n) || "—",
            allergens: p.allergens ?? [],
            total: 0,
            cells: zeros(),
          };
          byDish.set(p.dish_id, row);
        }
        row.cells[i]! += p.portions;
        row.total += p.portions;
      }
      const rows = [...byDish.values()].sort(
        (a, b) => b.total - a.total || a.name.localeCompare(b.name, locale),
      );
      return {
        id: c.id,
        key: c.key,
        name: text(c.name_i18n),
        total: rows.reduce((n, r) => n + r.total, 0),
        cells: zeros().map((_, i) => rows.reduce((n, r) => n + r.cells[i]!, 0)),
        rows,
      };
    })
    .filter((c) => c.rows.length > 0);
  return { firms: [...firms], total: firms.reduce((n, f) => n + f.boxes, 0), categories: out };
}

export type PackingFirm = {
  id: string;
  name: string;
  deliveryTime: string | null;
  deadline: string;
  closed: boolean;
  boxes: number;
  active: number;
};
export type PackingRow = {
  seq: number;
  total: number;
  lastName: string;
  firstName: string;
  /** Kategori sırasıyla seçilen yemek; seçilmeyen kategori `null`. */
  picks: (string | null)[];
};
export type PackingGroup = {
  firm: PackingFirm;
  rows: PackingRow[];
  /** Kategori sırasıyla firmanın yemek dağılımı (paket karışımı). */
  mix: { name: string; count: number }[][];
};

export function buildPacking(
  selections: readonly PrintSelection[],
  firms: readonly PrintFirm[],
  categories: readonly Category[],
  text: Text,
  locale = "tr",
): PackingGroup[] {
  const cats = sortedCategories(categories);
  const info = new Map(firms.map((f) => [f.firm_id, f]));
  const groups = new Map<string, PackingGroup>();
  for (const s of selections) {
    let g = groups.get(s.firm_id);
    if (!g) {
      const f = info.get(s.firm_id);
      g = {
        firm: {
          id: s.firm_id,
          name: s.firm_name,
          deliveryTime: f?.delivery_time ?? null,
          deadline: f?.deadline ?? "",
          closed: f?.is_closed ?? false,
          boxes: f?.boxes ?? s.firm_total,
          active: f?.active_employees ?? 0,
        },
        rows: [],
        mix: [],
      };
      groups.set(s.firm_id, g);
    }
    g.rows.push({
      seq: s.firm_seq,
      total: s.firm_total,
      lastName: s.last_name,
      firstName: s.first_name,
      picks: cats.map((c) => {
        const p = s.picks?.[c.key];
        return p ? text(p.name_i18n) || "—" : null;
      }),
    });
  }
  for (const g of groups.values()) {
    g.mix = cats
      .map((_, i) => {
        const counts = new Map<string, number>();
        for (const r of g.rows) {
          const name = r.picks[i];
          if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
        }
        return [...counts]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, locale));
      })
      .filter((m) => m.length > 0);
  }
  return [...groups.values()];
}

// ---------------------------------------------------------------------------
// Sayfa tahmini (kart üzerindeki "≈ n sayfa"). Paketleme listesi akışlı basılır; satır ve başlık
// yükseklikleri selections.css'teki sabit ölçülerle aynıdır (px @96 dpi, A4 içerik 271 mm).
// ---------------------------------------------------------------------------
export const PACKING_DIMS = { page: 1024, title: 60, head: 76, row: 20, gap: 18 } as const;

export function estimateKitchenPages(
  groupSizes: readonly number[],
  options: { summary: boolean; packing: boolean },
): number {
  const sizes = groupSizes.filter((n) => n > 0);
  if (sizes.length === 0) return 0;
  let pages = options.summary ? 1 : 0;
  if (!options.packing) return pages;
  const { page, title, head, row, gap } = PACKING_DIMS;
  pages += 1;
  let used: number = title;
  for (const n of sizes) {
    if (used > title) used += gap;
    if (used + head + row > page) {
      pages++;
      used = 0;
    }
    used += head;
    let left = n;
    while (left > 0) {
      const fit = Math.floor((page - used) / row);
      if (fit >= left) {
        used += left * row;
        left = 0;
      } else {
        left -= Math.max(0, fit);
        pages++;
        used = head; // başlık yeni sayfada tekrar basılır
      }
    }
  }
  return pages;
}
