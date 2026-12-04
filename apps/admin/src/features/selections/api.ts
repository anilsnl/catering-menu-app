// Günlük seçimler veri erişimi. Sayılar RPC'lerden (security invoker, RLS'e tabi); çıktı RPC'leri
// yalnızca catering yöneticisine açık (`app.require_catering_admin`). Hata olursa Supabase hatası fırlatılır.
import { supabase } from "../../supabase.ts";
import type {
  Category,
  DishRow,
  FirmRow,
  IsoDate,
  ParticipationRow,
  PortionRow,
  PrintFirm,
  PrintPortion,
  PrintSelection,
} from "./types.ts";

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export async function loadCategories(): Promise<Category[]> {
  return check(
    await supabase.from("categories").select("id, key, name_i18n, sort").order("sort").order("id"),
  ) as Category[];
}

export type SummaryData = {
  portions: PortionRow[];
  participation: ParticipationRow[];
  firms: FirmRow[];
  dishes: DishRow[];
};

/** Özet: `daily_portions` + `firm_participation`; ad, görsel ve teslim saati tablolardan. */
export async function loadSummary(day: IsoDate): Promise<SummaryData> {
  const [portions, participation, firms] = await Promise.all([
    supabase.rpc("daily_portions", { p_day: day }),
    supabase.rpc("firm_participation", { p_day: day }),
    supabase.from("firms").select("id, name, delivery_time"),
  ]);
  const p = (check(portions) ?? []) as PortionRow[];
  const ids = [...new Set(p.map((r) => r.dish_id))];
  const dishes = ids.length
    ? (check(
        await supabase
          .from("dishes")
          .select("id, category_id, name_i18n, image_path, allergens")
          .in("id", ids),
      ) as DishRow[])
    : [];
  return {
    portions: p,
    participation: (check(participation) ?? []) as ParticipationRow[],
    firms: (check(firms) ?? []) as FirmRow[],
    dishes,
  };
}

/** Firmalar: teslim sırası, kapanış durumu (sunucu saati) ve kutu sayısı. */
export async function loadPrintFirms(day: IsoDate): Promise<PrintFirm[]> {
  return (check(await supabase.rpc("print_firms", { p_day: day })) ?? []) as PrintFirm[];
}

/** `ids`: `null` = tüm firmalar; boş dizi = kapsam boş (istek atılmaz). */
const firmArgs = (day: IsoDate, ids: string[] | null) =>
  ids === null ? { p_day: day } : { p_day: day, p_firm_ids: ids };

export async function loadPrintPortions(day: IsoDate, ids: string[] | null): Promise<PrintPortion[]> {
  if (ids && ids.length === 0) return [];
  return (check(await supabase.rpc("print_portions", firmArgs(day, ids))) ?? []) as PrintPortion[];
}

export async function loadPrintSelections(day: IsoDate, ids: string[] | null): Promise<PrintSelection[]> {
  if (ids && ids.length === 0) return [];
  return (check(await supabase.rpc("print_selections", firmArgs(day, ids))) ??
    []) as unknown as PrintSelection[];
}
