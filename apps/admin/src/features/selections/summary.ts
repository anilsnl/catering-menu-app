// Özet: `daily_portions` ve `firm_participation` sonuçlarını ekran için gruplar. Sayılar olduğu gibi
// kullanılır (kabul kriteri: ekran RPC dönüşüyle birebir aynı).
import type { I18nText } from "@cma/i18n";
import type { Category, DishRow, FirmRow, ParticipationRow, PortionRow } from "./types.ts";

export type SummaryItem = { dishId: string; name: string; imagePath: string | null; portions: number };
export type SummaryCategory = { id: number; name: string; total: number; items: SummaryItem[] };
export type SummaryFirm = {
  id: string;
  name: string;
  selected: number;
  active: number;
  deadline: string;
  /** Firmanın kendi kapanışı geçti mi (gösterim; asıl denetim sunucuda). */
  closed: boolean;
};
export type Summary = {
  /** Teslim edilecek porsiyon = o gün seçim yapan çalışan (kişi başı bir kutu). */
  delivered: number;
  active: number;
  /** Seçim yapmayan: teslimat yapılmaz. */
  notSelected: number;
  categories: SummaryCategory[];
  firms: SummaryFirm[];
  closedCount: number;
  /** Tüm firmalar kapandı: mutfak listesi kesinleşti. */
  final: boolean;
  /** Açık firmalar içinde en erken kapanış. */
  nextDeadline: string | null;
};

export type SummaryInput = {
  portions: PortionRow[];
  participation: ParticipationRow[];
  firms: FirmRow[];
  dishes: DishRow[];
  categories: Category[];
  now: number;
  text: (v: I18nText) => string;
  locale: string;
};

const MISSING = "—";

/** Teslim saatine göre (saatsiz sona), sonra ada göre. */
export const byDelivery =
  (locale: string) =>
  (a: { name: string; delivery_time: string | null }, b: { name: string; delivery_time: string | null }) => {
    if (a.delivery_time !== b.delivery_time) {
      if (a.delivery_time === null) return 1;
      if (b.delivery_time === null) return -1;
      return a.delivery_time < b.delivery_time ? -1 : 1;
    }
    return a.name.localeCompare(b.name, locale);
  };

export function buildSummary(input: SummaryInput): Summary {
  const { portions, participation, firms, dishes, categories, now, text, locale } = input;
  const dishById = new Map(dishes.map((d) => [d.id, d]));

  const cats: SummaryCategory[] = [...categories]
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((c) => {
      const items = portions
        .filter((p) => p.category_id === c.id)
        .map((p) => {
          const d = dishById.get(p.dish_id);
          return {
            dishId: p.dish_id,
            name: (d && text(d.name_i18n)) || MISSING,
            imagePath: d?.image_path ?? null,
            portions: p.portions,
          };
        })
        .sort((a, b) => b.portions - a.portions || a.name.localeCompare(b.name, locale));
      return {
        id: c.id,
        name: text(c.name_i18n),
        total: items.reduce((n, i) => n + i.portions, 0),
        items,
      };
    })
    .filter((c) => c.items.length > 0);

  const firmById = new Map(firms.map((f) => [f.id, f]));
  const rows = participation
    .map((p) => {
      const f = firmById.get(p.firm_id);
      return {
        id: p.firm_id,
        name: f?.name ?? MISSING,
        delivery_time: f?.delivery_time ?? null,
        selected: p.selected_employees,
        active: p.active_employees,
        deadline: p.deadline,
        closed: now >= Date.parse(p.deadline),
      };
    })
    .sort(byDelivery(locale))
    .map((f): SummaryFirm => ({
      id: f.id,
      name: f.name,
      selected: f.selected,
      active: f.active,
      deadline: f.deadline,
      closed: f.closed,
    }));

  const delivered = rows.reduce((n, f) => n + f.selected, 0);
  const active = rows.reduce((n, f) => n + f.active, 0);
  const open = rows.filter((f) => !f.closed).map((f) => f.deadline);
  const nextDeadline = open.length ? open.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null;

  return {
    delivered,
    active,
    notSelected: Math.max(0, active - delivered),
    categories: cats,
    firms: rows,
    closedCount: rows.length - open.length,
    final: rows.length > 0 && open.length === 0,
    nextDeadline,
  };
}
