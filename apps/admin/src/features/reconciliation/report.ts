// Günlük mutabakat (#26) saf mantığı. Sayılar `monthly_reconciliation(firma, ay)` RPC'sinden gelir
// (servis günü başına seçen = teslim edilen porsiyon; kapalı günler yok, açılmış hafta sonu var).
// Burada yalnızca hangi satırın gösterileceği ve toplamlar hesaplanır; Excel aynı toplamı yazar.
import type { Cell, SheetSpec } from "@cma/excel";

export type IsoDate = string;
export type Month = string;

/** `monthly_reconciliation` satırı. */
export type ReconRow = {
  day: IsoDate;
  selected_employees: number;
  is_closed: boolean;
  active_employees: number;
  not_selected: number;
  /** Firmanın o günkü kapanış anı (firmanın kendi saati, yoksa tenant varsayılanı). */
  deadline: string;
};

export function parseMonth(value: string | null | undefined): Month | null {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return null;
  const m = Number(value.slice(5));
  return m >= 1 && m <= 12 ? value : null;
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
}

export const monthOf = (day: IsoDate): Month => day.slice(0, 7);

/**
 * Gösterilen günler: bugün ve öncesi, tarih sırasıyla. İleri günlerde önceden yapılmış seçimler
 * olabilir ama gün kapanmadığı için rapora girmez.
 */
export const visibleRows = (rows: readonly ReconRow[], today: IsoDate): ReconRow[] =>
  rows.filter((r) => r.day <= today).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

export type Summary = {
  /** Kapanmış gün sayısı */
  closedDays: number;
  /** Toplam porsiyon: yalnızca kapanmış günler (sonradan değişmez) */
  total: number;
  notSelected: number;
  /** Kapanmış gün başına ortalama porsiyon (yuvarlanmış) */
  average: number;
  /** Seçen / (seçen + seçmeyen), yüzde; kapanmış gün yoksa null */
  participation: number | null;
  /** Bugünkü aktif çalışan sayısı */
  active: number;
  /** Henüz kapanmamış gün (bugün) */
  openDay: ReconRow | null;
};

export function summarize(rows: readonly ReconRow[]): Summary {
  const closed = rows.filter((r) => r.is_closed);
  const total = closed.reduce((a, r) => a + r.selected_employees, 0);
  const notSelected = closed.reduce((a, r) => a + r.not_selected, 0);
  return {
    closedDays: closed.length,
    total,
    notSelected,
    average: closed.length ? Math.round(total / closed.length) : 0,
    participation: total + notSelected ? Math.round((100 * total) / (total + notSelected)) : null,
    active: rows.at(-1)?.active_employees ?? 0,
    openDay: rows.find((r) => !r.is_closed) ?? null,
  };
}

/** Excel başlıkları ve metinleri (sözlükten, tenant dilinde). */
export type SheetLabels = {
  sheet: string;
  firm: string;
  date: string;
  weekday: string;
  selected: string;
  notSelected: string;
  delivered: string;
  status: string;
  total: string;
  weekdayOf: (day: IsoDate) => string;
  statusOf: (row: ReconRow) => string;
  closedDays: (n: number) => string;
};

/**
 * Tek sayfa: her satırda firma (birden fazla firmanın dosyası birleştirilebilsin), tarih (Excel
 * tarihi), günlük sayılar ve durum; en altta ekrandaki toplamla aynı "kapanan günler" toplamı.
 */
export function sheetSpec(firm: string, rows: readonly ReconRow[], s: Summary, l: SheetLabels): SheetSpec {
  const data: Cell[][] = rows.map((r) => [
    firm,
    new Date(`${r.day}T00:00:00Z`),
    l.weekdayOf(r.day),
    r.selected_employees,
    r.not_selected,
    r.selected_employees,
    l.statusOf(r),
  ]);
  data.push([firm, l.total, null, s.total, s.notSelected, s.total, l.closedDays(s.closedDays)]);
  return {
    name: l.sheet,
    columns: [
      { header: l.firm, width: 24 },
      { header: l.date, width: 12 },
      { header: l.weekday, width: 12 },
      { header: l.selected },
      { header: l.notSelected },
      { header: l.delivered },
      { header: l.status, width: 18 },
    ],
    rows: data,
  };
}
