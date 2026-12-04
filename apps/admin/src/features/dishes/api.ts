// Yemek kütüphanesinin veri erişimi. Yetki RLS'te: yalnızca catering admin okur ve yazar.
import { supabase } from "../../supabase.ts";
import type { ImageSet } from "./image.ts";
import type { Category, DishRow, I18nValue } from "./logic.ts";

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
  is_active: boolean;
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

/**
 * Üç boyutu `dishes/<hash>/<boyut>.webp` olarak yükler, anahtarı döner. İçerik aynıysa anahtar da
 * aynıdır; üzerine yazmak (upsert) zararsızdır.
 */
export async function uploadImageSet(set: ImageSet): Promise<string> {
  const results = await Promise.all(
    set.files.map((f) =>
      supabase.storage.from("dishes").upload(`${set.key}/${f.size}.webp`, f.bytes, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: true,
      }),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
  return set.key;
}
