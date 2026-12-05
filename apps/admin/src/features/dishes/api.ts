// Yemek kütüphanesinin veri erişimi. Yetki RLS'te: yalnızca catering admin okur ve yazar.
import { supabase } from "../../supabase.ts";
import type { Category, DeactivateResult, DishRow, FutureUsage, I18nValue } from "./logic.ts";

const DISH_COLUMNS = "id, category_id, name_i18n, description_i18n, allergens, tags, image_path, is_active";

export type Library = {
  categories: Category[];
  dishes: DishRow[];
  /** dish_id → en son menü günü (`YYYY-MM-DD`) */
  lastUsed: Map<string, string>;
};

export async function loadLibrary(): Promise<Library> {
  const [categories, dishes, lastUsed] = await Promise.all([
    supabase.from("categories").select("id, key, name_i18n, sort").order("sort"),
    supabase.from("dishes").select(DISH_COLUMNS),
    supabase.from("dish_last_used").select("dish_id, last_day"),
  ]);
  if (categories.error) throw categories.error;
  if (dishes.error) throw dishes.error;
  if (lastUsed.error) throw lastUsed.error;
  return {
    categories: categories.data as Category[],
    dishes: dishes.data as DishRow[],
    lastUsed: new Map(
      lastUsed.data.flatMap((r) => (r.dish_id && r.last_day ? [[r.dish_id, r.last_day] as const] : [])),
    ),
  };
}

export type DishInput = {
  category_id: number;
  name_i18n: I18nValue;
  description_i18n: I18nValue;
  tags: string[];
  allergens: string[];
  image_path: string | null;
  /** Omitted when unchanged, e.g. when `deactivateDish` deactivates the dish separately. */
  is_active?: boolean;
};

/** Yeni yemek (`id` yok) ya da güncelleme. Kaydedilen satırı döner. */
export async function saveDish(id: string | null, input: DishInput): Promise<DishRow> {
  const query = id
    ? supabase.from("dishes").update(input).eq("id", id)
    : supabase.from("dishes").insert(input);
  const { data, error } = await query.select(DISH_COLUMNS).single();
  if (error) throw error;
  return data as DishRow;
}

/** Menu days from today on that contain the dish, with lock state and choice count (#80; catering admin only). */
export async function dishFutureUsage(id: string): Promise<FutureUsage[]> {
  const { data, error } = await supabase.rpc("dish_future_usage", { p_dish_id: id });
  if (error) throw error;
  return data ?? [];
}

/**
 * Deactivates the dish in one transaction (#80). With `remove`, the server also deletes the dish's menu rows
 * on unlocked upcoming days and the employee choices for them; locked and past days are never touched.
 */
export async function deactivateDish(id: string, remove: boolean): Promise<DeactivateResult> {
  const { data, error } = await supabase.rpc("deactivate_dish", {
    p_dish_id: id,
    p_remove_from_menus: remove,
  });
  if (error) throw error;
  const r = (data ?? {}) as Partial<DeactivateResult>;
  return {
    removed_items: Number(r.removed_items ?? 0),
    removed_selections: Number(r.removed_selections ?? 0),
    kept_locked: Number(r.kept_locked ?? 0),
  };
}
