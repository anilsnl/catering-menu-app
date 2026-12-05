// Servis takvimi (#19) saf mantığı. Gün açık mı kuralı veritabanında (`is_service_day`,
// `service_calendar`); burası yalnızca gösterim ve "dokununca ne yazılacak" kararıdır.
// Tarihler `YYYY-MM-DD` takvim günü, aylar `YYYY-MM`.

export type IsoDate = string;
export type Month = string;

/** `service_calendar(ay)` satırı. */
export type CalendarDay = {
  day: IsoDate;
  is_open: boolean;
  /** `default`: varsayılan iş günü kuralı · `override`: `service_days` satırı var */
  source: "default" | "override" | string;
  note: string | null;
};

const parse = (iso: IsoDate) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

/** ISO haftanın günü: 1 = Pazartesi … 7 = Pazar */
export const isoDow = (iso: IsoDate) => ((parse(iso).getUTCDay() + 6) % 7) + 1;

/** Adresteki `?ay=` değeri geçerliyse kendisi. */
export function parseMonth(value: string | null | undefined): Month | null {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return null;
  const m = Number(value.slice(5));
  return m >= 1 && m <= 12 ? value : null;
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export const firstOfMonth = (month: Month): IsoDate => `${month}-01`;
export const monthOf = (day: IsoDate): Month => day.slice(0, 7);

export type Cell = {
  day: IsoDate;
  /** Ayın günü (1–31) */
  date: number;
  open: boolean;
  /** Varsayılan iş günü kuralına göre açık olurdu */
  defaultOpen: boolean;
  /** Varsayılandan farklı: tasarımda turuncu çerçeve */
  differs: boolean;
  /** Gün bazında kaydı var (`service_days`) */
  override: boolean;
  note: string | null;
  past: boolean;
  today: boolean;
};

/**
 * Ay ızgarası (Pazartesi başlar). `leading`: ayın ilk gününden önceki boş hücre sayısı.
 * `overrides`: gün bazında kaydı olan günler (istisnalar listesi, not düzenleme).
 */
export function calendarCells(days: readonly CalendarDay[], workdays: readonly number[], today: IsoDate) {
  const cells: Cell[] = days.map((d) => {
    const defaultOpen = workdays.includes(isoDow(d.day));
    return {
      day: d.day,
      date: Number(d.day.slice(8)),
      open: d.is_open,
      defaultOpen,
      differs: d.is_open !== defaultOpen,
      override: d.source === "override",
      note: d.note,
      past: d.day < today,
      today: d.day === today,
    };
  });
  return {
    leading: cells[0] ? isoDow(cells[0].day) - 1 : 0,
    cells,
    overrides: cells.filter((c) => c.override),
  };
}

export type ToggleChange = { kind: "upsert"; is_open: boolean } | { kind: "delete" };

/**
 * Güne dokununca: yeni durum varsayılanla aynıysa gün bazındaki satır silinir (varsayılan iş günleri
 * sonradan değişirse eski satır günü sabitlemesin), değilse yeni durum yazılır.
 */
export function toggleChange(day: CalendarDay, workdays: readonly number[]): ToggleChange {
  const next = !day.is_open;
  const defaultOpen = workdays.includes(isoDow(day.day));
  return next === defaultOpen ? { kind: "delete" } : { kind: "upsert", is_open: next };
}

/** İyimser güncelleme: sunucunun döneceği satırın aynısı. */
export function applyToggle(
  days: readonly CalendarDay[],
  day: IsoDate,
  change: ToggleChange,
  workdays: readonly number[],
): CalendarDay[] {
  return days.map((d) => {
    if (d.day !== day) return d;
    if (change.kind === "delete") {
      return { day: d.day, is_open: workdays.includes(isoDow(d.day)), source: "default", note: null };
    }
    return { ...d, is_open: change.is_open, source: "override" };
  });
}

/**
 * The day could not be saved. The server's day locks get their own message: a past day (#100) and a day whose first
 * cutoff has passed (#151); anything else gets the generic one.
 */
export function saveErrorKey(error: unknown): string {
  const hint = (error as { hint?: string | null } | null)?.hint;
  if (hint === "past_day") return "admin.settings.calendar.pastError";
  if (hint === "day_locked") return "admin.settings.calendar.lockedError";
  return "admin.settings.calendar.saveError";
}
