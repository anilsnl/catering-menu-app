// Ayarlar ekranının veri erişimi (#19). Yazma yalnızca catering yöneticisine açık (RLS); kayıt
// (`settings_audit`) trigger'la yazılır, buradan yazılmaz. Hatalar Supabase hatası olarak fırlatılır.
import { localized, type I18nText } from "@cma/i18n";
import tenant from "virtual:tenant";
import { supabase } from "../../supabase.ts";
import type { AuditEntry } from "./audit.ts";
import { firstOfMonth, type CalendarDay, type IsoDate, type Month } from "./calendar.ts";
import type { Patch, Settings } from "./form.ts";

const SETTINGS_COLUMNS =
  "default_cutoff_time, default_workdays, login_max_attempts, login_lock_minutes, kvkk_url, selection_retention_months";

export const AUDIT_PAGE = 20;

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export async function loadSettings(): Promise<Settings> {
  const rows = check(await supabase.from("tenant_settings").select(SETTINGS_COLUMNS).limit(1));
  const row = rows?.[0];
  if (!row) throw new Error("tenant_settings satırı yok");
  return row;
}

/** Yalnızca değişen kolonlar; dönen satır yeni durumdur. */
export async function saveSettings(patch: Patch): Promise<Settings> {
  const row = check(
    await supabase.from("tenant_settings").update(patch).eq("id", true).select(SETTINGS_COLUMNS).single(),
  );
  if (!row) throw new Error("tenant_settings güncellenmedi");
  return row;
}

export async function loadCalendar(month: Month): Promise<CalendarDay[]> {
  return check(await supabase.rpc("service_calendar", { p_month: firstOfMonth(month) })) ?? [];
}

export async function setDayOpen(day: IsoDate, isOpen: boolean): Promise<void> {
  check(await supabase.from("service_days").upsert({ day, is_open: isOpen }, { onConflict: "day" }));
}

export async function resetDay(day: IsoDate): Promise<void> {
  check(await supabase.from("service_days").delete().eq("day", day));
}

export async function setDayNote(day: IsoDate, note: string | null): Promise<void> {
  check(await supabase.from("service_days").update({ note }).eq("day", day));
}

export async function loadAudit(before?: number): Promise<AuditEntry[]> {
  let q = supabase
    .from("settings_audit")
    .select("id, at, actor, table_name, row_key, action, changes")
    .order("id", { ascending: false })
    .limit(AUDIT_PAGE);
  if (before !== undefined) q = q.lt("id", before);
  return (check(await q) ?? []) as AuditEntry[];
}

export type Names = {
  users: { user_id: string; full_name: string | null; email: string }[];
  firms: { id: string; name: string }[];
  packages: { id: string; name: string }[];
};

/**
 * Kayıttaki kişi, firma ve paket adları. Biri yüklenemezse kayıt yine gösterilir (ad yerine
 * "Silinmiş kullanıcı" gibi genel bir metinle); bu yüzden hatalar yutulur.
 */
export async function loadNames(lang: string): Promise<Names> {
  const [users, firms, packages] = await Promise.allSettled([
    supabase.rpc("admin_users").then(check),
    supabase.from("firms").select("id, name").then(check),
    supabase.from("packages").select("id, name_i18n").then(check),
  ]);
  return {
    users: users.status === "fulfilled" ? (users.value ?? []) : [],
    firms: firms.status === "fulfilled" ? (firms.value ?? []) : [],
    packages:
      packages.status === "fulfilled"
        ? (packages.value ?? []).map((p) => ({
            id: p.id,
            name: localized(p.name_i18n as I18nText, lang, tenant.i18n.defaultLocale),
          }))
        : [],
  };
}
