// Haftalık menü ekranının saf mantığı (#21). Saat ve kural kararları sunucudadır; bunlar yalnızca gösterim.
import type { EmployeeWeekResult } from "@cma/supabase";

export type Week = Extract<EmployeeWeekResult, { ok: true }>;
export type WeekDay = Week["days"][number];
export type Category = Week["categories"][number];

/** Tenant saat dilimindeki bugün: `YYYY-MM-DD`. */
export function tenantToday(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Takvim gününü biçimlemek için öğlen UTC: hiçbir saat diliminde güne kaymaz. */
export const dayDate = (day: string) => new Date(`${day}T12:00:00Z`);

export const visibleDays = (week: Week) => week.days.filter((d) => d.is_open);

export const isOpenForSelection = (d: WeekDay, now: Date) => new Date(d.deadline) > now;

/** Bugün açıksa bugün (kapanmış olsa da seçimini görsün); değilse seçimi açık ilk gün; o da yoksa son gün. */
export function defaultDay(week: Week, today: string, now: Date): string | undefined {
  const days = visibleDays(week);
  return (
    days.find((d) => d.day === today)?.day ??
    days.find((d) => d.day > today && isOpenForSelection(d, now))?.day ??
    days.at(-1)?.day
  );
}

export const selectionFor = (d: WeekDay, categoryId: number) =>
  d.selections.find((s) => s.category_id === categoryId)?.dish_id;

export const pickedCount = (d: WeekDay, categories: readonly Category[]) =>
  categories.filter((c) => selectionFor(d, c.id) !== undefined).length;

/** Seçimi uygular (null: kaldır); hafta nesnesi değiştirilmez. */
export function applySelection(week: Week, day: string, categoryId: number, dishId: string | null): Week {
  return {
    ...week,
    days: week.days.map((d) => {
      if (d.day !== day) return d;
      const rest = d.selections.filter((s) => s.category_id !== categoryId);
      const selections = dishId ? [...rest, { category_id: categoryId, dish_id: dishId }] : rest;
      return { ...d, selections: selections.sort((a, b) => a.category_id - b.category_id) };
    }),
  };
}

/** Kapanışa kalan süre; dakika yukarı yuvarlanır (30 sn kaldıysa "1 dk"). */
export function remaining(deadline: string, now: Date): { hours: number; minutes: number; passed: boolean } {
  const ms = new Date(deadline).getTime() - now.getTime();
  if (ms <= 0) return { hours: 0, minutes: 0, passed: true };
  const total = Math.ceil(ms / 60_000);
  return { hours: Math.floor(total / 60), minutes: total % 60, passed: false };
}
