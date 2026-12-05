// Sunucu hatalarını (Postgres `hint` / kodu) kullanıcıya gösterilecek sözlük anahtarına eşler.

const HINTS = new Set([
  "menu_locked",
  "week_not_empty",
  "menu_published",
  "source_empty",
  "category_mismatch",
  "day_outside_week",
  "invalid",
  // #12: pasif yemek menüye eklenemez (menu_items_active_dish trigger'ı)
  "dish_inactive",
  // #100: geçmiş günün servis durumu değişmez (service_days_past_lock trigger'ı)
  "past_day",
  // #151: a day's service state cannot change once its first cutoff has passed (same trigger)
  "day_locked",
]);

export function errorKey(error: unknown): string {
  const e = (error ?? {}) as { hint?: string | null; code?: string };
  if (e.hint && HINTS.has(e.hint)) return `admin.weeklyMenu.errors.${e.hint}`;
  if (e.code === "23505") return "admin.weeklyMenu.errors.duplicate";
  if (e.code === "42501") return "admin.weeklyMenu.errors.forbidden";
  return "admin.weeklyMenu.errors.generic";
}
