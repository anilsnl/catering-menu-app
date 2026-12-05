// Firmalar ekranının veri erişimi (#15). Yetki RLS'de: firmaları yazma ve QR yenileme yalnızca catering
// yöneticisine açık; firma yetkilisi yalnızca kendi firma satırını okur.
import type { Json, RotateFirmQrResult } from "@cma/supabase";
import tenant from "virtual:tenant";
import { supabase } from "../../supabase.ts";
import type { AdminUser } from "../admins/logic.ts";
import { firmInsertValues, firmUpdateValues, type FirmValue } from "./logic.ts";

const FIRM_COLUMNS =
  "id, name, slug, package_id, quota, cutoff_time, delivery_time, logo_path, qr_token, short_code, is_active";

export type FirmRow = {
  id: string;
  name: string;
  slug: string;
  package_id: string;
  quota: number;
  cutoff_time: string | null;
  delivery_time: string | null;
  logo_path: string | null;
  qr_token: string;
  short_code: string;
  is_active: boolean;
};

export type PackageOption = { id: string; name_i18n: Json };

export type FirmsData = {
  firms: FirmRow[];
  packages: PackageOption[];
  /** Firma → aktif çalışan sayısı (kontenjan tabanı). */
  active: Record<string, number>;
  /** Firma yetkilileri (`admin_users`, yalnızca `firm_admin`). */
  firmAdmins: AdminUser[];
  /** Tenant varsayılan kapanış saati (`HH:MM:SS`). */
  defaultCutoff: string | null;
};

/** Tenant saat dilimindeki bugün (`YYYY-MM-DD`). */
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tenant.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export async function loadFirms(): Promise<FirmsData> {
  const [firms, packages, participation, admins, settings] = await Promise.all([
    supabase.from("firms").select(FIRM_COLUMNS).order("name"),
    supabase.from("packages").select("id, name_i18n").order("sort").order("created_at"),
    // Aktif çalışan sayısı: firma başına (security invoker, RLS'e tabi)
    supabase.rpc("firm_participation", { p_day: today() }),
    supabase.rpc("admin_users"),
    supabase.from("tenant_settings").select("default_cutoff_time").maybeSingle(),
  ]);
  for (const r of [firms, packages, participation, admins, settings]) if (r.error) throw r.error;
  const active: Record<string, number> = Object.fromEntries(
    (participation.data ?? []).map((p) => [p.firm_id, p.active_employees]),
  );
  // firm_participation yalnızca aktif firmaları sayar; pasif firmaların aktif çalışanı ayrıca (satır
  // çekmeden, yalnızca sayı)
  const inactive = (firms.data ?? []).filter((f) => !f.is_active);
  const counts = await Promise.all(inactive.map((f) => activeEmployeeCount(f.id)));
  inactive.forEach((f, i) => (active[f.id] = counts[i] ?? 0));
  return {
    firms: firms.data ?? [],
    packages: packages.data ?? [],
    active,
    firmAdmins: (admins.data ?? []).filter((u) => u.role === "firm_admin"),
    defaultCutoff: settings.data?.default_cutoff_time ?? null,
  };
}

/** Firmanın aktif çalışan sayısı (kontenjan tabanı). */
export async function activeEmployeeCount(firmId: string): Promise<number> {
  const { count, error } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true })
    .eq("firm_id", firmId)
    .eq("is_active", true);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Creates a firm (`id` null) or updates one, and returns the saved row. The server generates the QR token and
 * the firm code; an update never sends the address, which is locked after the first save (#99).
 */
export async function saveFirm(id: string | null, value: FirmValue): Promise<FirmRow> {
  const q = id
    ? supabase.from("firms").update(firmUpdateValues(value)).eq("id", id)
    : supabase.from("firms").insert(firmInsertValues(value));
  const { data, error } = await q.select(FIRM_COLUMNS).single();
  if (error) throw error;
  return data;
}

/**
 * Firma logosunu seçer ya da kaldırır (`null`) (#23). Firmalar tablosuna yazma yetkisi olmayan firma
 * yetkilisi de kendi firması için çağırabilir; anahtar firmanın klasöründe ve yüklü olmalı (sunucu denetler).
 */
export async function setFirmLogo(firmId: string, key: string | null): Promise<void> {
  // Üretilen tip `p_key`'i zorunlu metin sanıyor; fonksiyon null'ı "kaldır" olarak kabul eder.
  const { error } = await supabase.rpc("set_firm_logo", { p_firm_id: firmId, p_key: key as string });
  if (error) throw error;
}

/** Yeni QR token ve yeni firma kodu; eskileri hemen geçersiz (#15, #77). */
export async function rotateQr(firmId: string): Promise<RotateFirmQrResult> {
  const { data, error } = await supabase.rpc("rotate_firm_qr", { p_firm_id: firmId });
  if (error) throw error;
  const r = (data ?? {}) as Partial<RotateFirmQrResult>;
  if (typeof r.qr_token !== "string" || typeof r.short_code !== "string") throw new Error("rotate_firm_qr");
  return { qr_token: r.qr_token, short_code: r.short_code };
}
