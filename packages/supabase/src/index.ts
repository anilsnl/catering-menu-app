export type { Database, Json, Tables, TablesInsert, TablesUpdate } from "./database.types";

/** Çevrilebilir alan: {"tr": "...", "en": "..."}. Eksik dilde varsayılan dile düşer. */
export type I18nText = Partial<Record<string, string>>;

/** Hata ipuçları (Postgres `hint`), arayüzde çevrilmiş mesaja eşlenir. */
export const dbErrorHints = [
  "quota_exceeded",
  "quota_below_active",
  "day_outside_week",
  "category_mismatch",
  "inactive",
  "closed_day",
  "cutoff_passed",
  "not_on_menu",
] as const;
export type DbErrorHint = (typeof dbErrorHints)[number];
