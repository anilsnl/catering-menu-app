// Haftalık menü veri erişimi. Yetki ve kurallar veritabanında (RLS, kilit trigger'ı, copy_week);
// buradaki fonksiyonlar hata olursa Supabase hatasını fırlatır, ekran `errorKey` ile mesaja çevirir.
import type { I18nText } from "@cma/i18n";
import { supabase } from "../../supabase.ts";
import type { RuleInput } from "../../shared/menuRules.ts";
import { addDays, type DayOverrides, type IsoDate } from "./week.ts";

export type Category = { id: number; key: string; name_i18n: I18nText; sort: number };
export type Pkg = { id: string; name_i18n: I18nText; cover_path: string | null };
export type Dish = {
  id: string;
  category_id: number;
  name_i18n: I18nText;
  image_path: string | null;
  tags: string[];
  is_active: boolean;
};
export type MenuItem = {
  id: string;
  weekly_menu_id: string;
  day: IsoDate;
  category_id: number;
  dish_id: string;
  sort: number;
  dish: Dish;
};
export type WeeklyMenu = { id: string; status: "draft" | "published"; published_at: string | null };
export type Settings = { workdays: number[] };

export type Base = { packages: Pkg[]; categories: Category[]; settings: Settings };
export type WeekData = {
  menu: WeeklyMenu | null;
  items: MenuItem[];
  overrides: DayOverrides;
  rules: RuleInput[];
  /** Gün → menü kapanışı (ISO zaman). Yayındaki menüde bu andan sonra gün kilitlenir. */
  deadlines: Record<IsoDate, string>;
};

/** Veritabanı varsayılanıyla aynı (tenant_settings.default_workdays). */
const DEFAULT_WORKDAYS = [1, 2, 3, 4, 5];

const DISH_COLUMNS = "id, category_id, name_i18n, image_path, tags, is_active";
const ITEM_COLUMNS = `id, weekly_menu_id, day, category_id, dish_id, sort, dish:dishes(${DISH_COLUMNS})`;

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export async function loadBase(): Promise<Base> {
  const [packages, categories, settings] = await Promise.all([
    supabase
      .from("packages")
      .select("id, name_i18n, cover_path")
      .eq("is_active", true)
      .order("sort")
      .order("id"),
    supabase.from("categories").select("id, key, name_i18n, sort").order("sort").order("id"),
    supabase.from("tenant_settings").select("default_workdays").limit(1),
  ]);
  const s = check(settings)?.[0];
  return {
    packages: check(packages) as Pkg[],
    categories: check(categories) as Category[],
    settings: { workdays: s?.default_workdays?.length ? s.default_workdays : DEFAULT_WORKDAYS },
  };
}

export async function loadWeek(packageId: string, monday: IsoDate): Promise<WeekData> {
  const sunday = addDays(monday, 6);
  const [menus, days, rules, deadlines] = await Promise.all([
    supabase
      .from("weekly_menus")
      .select("id, status, published_at")
      .eq("package_id", packageId)
      .eq("week_start", monday)
      .limit(1),
    supabase.from("service_days").select("day, is_open").gte("day", monday).lte("day", sunday),
    supabase.from("package_rules").select("category_id, option_count").eq("package_id", packageId),
    supabase.rpc("menu_day_deadlines", { p_package_id: packageId, p_week_start: monday }),
  ]);
  const menu = (check(menus)?.[0] ?? null) as WeeklyMenu | null;
  let items: MenuItem[] = [];
  if (menu) {
    items = check(
      await supabase.from("menu_items").select(ITEM_COLUMNS).eq("weekly_menu_id", menu.id).order("sort"),
    ) as unknown as MenuItem[];
  }
  return {
    menu,
    items,
    overrides: Object.fromEntries((check(days) ?? []).map((d) => [d.day, d.is_open])),
    rules: (check(rules) ?? []) as RuleInput[],
    deadlines: Object.fromEntries((check(deadlines) ?? []).map((d) => [d.day, d.deadline])),
  };
}

/** Kütüphane: yalnızca aktif yemekler. */
export async function loadLibrary(): Promise<Dish[]> {
  return check(await supabase.from("dishes").select(DISH_COLUMNS).eq("is_active", true)) as Dish[];
}

/** Haftanın menü satırı yoksa taslak olarak oluşturur. */
export async function ensureMenu(packageId: string, monday: IsoDate): Promise<WeeklyMenu> {
  const r = await supabase
    .from("weekly_menus")
    .insert({ package_id: packageId, week_start: monday })
    .select("id, status, published_at")
    .single();
  return check(r) as WeeklyMenu;
}

export async function addItem(row: {
  weekly_menu_id: string;
  day: IsoDate;
  category_id: number;
  dish_id: string;
  sort: number;
}): Promise<MenuItem> {
  return check(
    await supabase.from("menu_items").insert(row).select(ITEM_COLUMNS).single(),
  ) as unknown as MenuItem;
}

/** Sıra ve gün değişiklikleri tek istekte (upsert, tek işlem). */
export async function saveItems(rows: Omit<MenuItem, "dish">[]): Promise<void> {
  check(await supabase.from("menu_items").upsert(rows, { onConflict: "id" }));
}

export async function removeItem(id: string): Promise<void> {
  check(await supabase.from("menu_items").delete().eq("id", id));
}

export type CopyResult = { copied: number; skipped_inactive: number; skipped_closed: number };

/** Atomik kopyalama: hedef hafta taslak ve boş olmalı (sunucuda denetlenir). */
export async function copyWeek(packageId: string, from: IsoDate, to: IsoDate): Promise<CopyResult> {
  const data = check(
    await supabase.rpc("copy_week", { p_package_id: packageId, p_from_week: from, p_to_week: to }),
  );
  return data as unknown as CopyResult;
}

/** Yayın zamanı sunucuda da yazılır (trigger); istemcinin saati esas alınmaz. */
export async function publish(menuId: string): Promise<WeeklyMenu> {
  const r = await supabase
    .from("weekly_menus")
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", menuId)
    .select("id, status, published_at")
    .single();
  return check(r) as WeeklyMenu;
}

export async function setServiceDay(day: IsoDate, isOpen: boolean): Promise<void> {
  check(await supabase.from("service_days").upsert({ day, is_open: isOpen }, { onConflict: "day" }));
}
