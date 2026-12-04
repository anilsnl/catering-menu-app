// Gün yardımcıları. Tarihler takvim günüdür (`YYYY-MM-DD`); saat dilimi yalnızca "bugün"de devreye girer.
import type { IsoDate } from "./types.ts";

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

/** Adresten gelen değer gerçek bir takvim günü mü. */
export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && format(parse(value)) === value;
}

/** Verilen andaki takvim günü, tenant saat diliminde. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export type Relative = "yesterday" | "today" | "tomorrow";

export function relativeDay(day: IsoDate, today: IsoDate): Relative | null {
  if (day === today) return "today";
  if (day === addDays(today, -1)) return "yesterday";
  if (day === addDays(today, 1)) return "tomorrow";
  return null;
}

/** Biçimlemek için: takvim günü UTC gece yarısı; yalnızca `timeZone: "UTC"` ile biçimlenir. */
export const dayDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`);
