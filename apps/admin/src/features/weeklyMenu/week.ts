// Hafta ve gün yardımcıları. Tarihler `YYYY-MM-DD` (takvim günü); saat dilimi yalnızca "bugün"de
// devreye girer. Servis günü kuralı veritabanındaki `is_service_day` ile aynıdır.

export type IsoDate = string;

const parse = (iso: IsoDate) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
const format = (date: Date): IsoDate => date.toISOString().slice(0, 10);

export const addDays = (iso: IsoDate, n: number): IsoDate => {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return format(d);
};

/** ISO haftanın günü: 1 = Pazartesi … 7 = Pazar */
export const isoDow = (iso: IsoDate) => ((parse(iso).getUTCDay() + 6) % 7) + 1;

export const mondayOf = (iso: IsoDate): IsoDate => addDays(iso, 1 - isoDow(iso));

/** Geçerli bir tarih ve pazartesi mi (adresten gelen değer için). */
export function isMonday(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parse(value);
  return format(d) === value && isoDow(value) === 1;
}

/** ISO 8601 hafta numarası. */
export function isoWeek(iso: IsoDate): number {
  const thursday = parse(addDays(iso, 4 - isoDow(iso)));
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
}

/** Verilen andaki takvim günü, tenant saat diliminde. */
/** Ekranın haftası: adresteki pazartesi; yoksa içinde bulunulan hafta (karar, open-questions 23). */
export function defaultWeek(param: string, today: IsoDate): IsoDate {
  return isMonday(param) ? param : mondayOf(today);
}

export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export const weekDays = (monday: IsoDate): IsoDate[] =>
  Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** Gün bazında istisna (`service_days`), yoksa varsayılan iş günleri. */
export type DayOverrides = Record<IsoDate, boolean>;

export const isServiceDay = (day: IsoDate, overrides: DayOverrides, workdays: readonly number[]) =>
  overrides[day] ?? workdays.includes(isoDow(day));

export type Column = { day: IsoDate; open: boolean };

/**
 * Haftanın kolonları: varsayılan iş günleri her zaman (kapatılmışsa `open: false`, soluk gösterilir),
 * diğer günler yalnızca açıldıysa (ör. Cumartesi).
 */
export const weekColumns = (
  monday: IsoDate,
  overrides: DayOverrides,
  workdays: readonly number[],
): Column[] =>
  weekDays(monday)
    .map((day) => ({
      day,
      open: isServiceDay(day, overrides, workdays),
      workday: workdays.includes(isoDow(day)),
    }))
    .filter((c) => c.open || c.workday)
    .map(({ day, open }) => ({ day, open }));

/** Kolon olarak görünmeyen (kapalı, iş günü olmayan) günler: "Gün aç" menüsü. */
export const hiddenDays = (
  monday: IsoDate,
  overrides: DayOverrides,
  workdays: readonly number[],
): IsoDate[] => {
  const shown = new Set(weekColumns(monday, overrides, workdays).map((c) => c.day));
  return weekDays(monday).filter((d) => !shown.has(d));
};
