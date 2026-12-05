// Günlük seçimler ve çıktılar (#18, #41): RPC ve tablo satırları. Sayılar sunucudan gelir;
// istemci yalnızca gruplar, sıralar ve biçimler.
import type { I18nText } from "@cma/i18n";

/** Takvim günü `YYYY-MM-DD`. */
export type IsoDate = string;

export type Category = { id: number; key: string; name_i18n: I18nText; sort: number };

/** `daily_portions(day)` */
export type PortionRow = { category_id: number; dish_id: string; portions: number };

/** `firm_participation(day)` */
export type ParticipationRow = {
  firm_id: string;
  selected_employees: number;
  active_employees: number;
  deadline: string;
};

export type FirmRow = { id: string; name: string; delivery_time: string | null };

export type DishRow = {
  id: string;
  category_id: number;
  name_i18n: I18nText;
  image_path: string | null;
  allergens: string[];
};

/** `print_firms(day)`: teslim sırası, kapanış durumu (sunucu saati), kutu sayısı. */
export type PrintFirm = {
  delivery_order: number;
  firm_id: string;
  name: string;
  slug: string;
  delivery_time: string | null;
  deadline: string;
  is_closed: boolean;
  boxes: number;
  active_employees: number;
};

/** `print_portions(day, firmalar)`: yemek × firma porsiyon. */
export type PrintPortion = {
  category_id: number;
  category_key: string;
  category_sort: number;
  dish_id: string;
  dish_name_i18n: I18nText;
  allergens: string[];
  firm_id: string;
  portions: number;
};

export type Pick = { dish_id: string; name_i18n: I18nText };

/** `print_selections(day, firmalar)`: kişi başına bir satır, teslim → soyad sırasıyla. */
export type PrintSelection = {
  delivery_order: number;
  firm_id: string;
  firm_name: string;
  firm_seq: number;
  firm_total: number;
  employee_id: string;
  last_name: string;
  first_name: string;
  /** Kategori anahtarı → seçilen yemek */
  picks: Record<string, Pick>;
};
