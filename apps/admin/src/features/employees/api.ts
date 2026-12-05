// Çalışan ekranlarının veri erişimi (#16, #25). Yetki RLS'de: catering yöneticisi her firmayı, firma
// yetkilisi yalnızca kendi firmalarını okur ve yazar; silme yok (pasife alma). Kontenjan trigger'da
// (`quota_exceeded`), anonimleştirme yalnızca catering yöneticisine açık RPC'de.
import type { EmployeeImportResult, EmployeeImportRow } from "@cma/supabase";
import { supabase } from "../../supabase.ts";
import type { Conflict, Employee, EmployeeInput, FirmInfo } from "./logic.ts";
import { SEARCH_PAGE_SIZE, type SearchHit } from "./search.ts";

const EMPLOYEE_COLUMNS =
  "id, firm_id, first_name, last_name, phone_last4, is_active, anonymized_at, created_at";
/** PostgREST `max_rows` (supabase/config.jsonc): liste bu boyutta sayfalarla okunur. */
const PAGE = 1000;

/** Catering yöneticisinin firma listesi (seçici). */
export async function loadFirms(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from("firms").select("id, name").order("name");
  if (error) throw error;
  return data;
}

/** Bütün firmalardaki aktif çalışan toplamı (catering başlığı); sayılamazsa `null`. */
export async function countActiveEmployees(): Promise<number | null> {
  const { count, error } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true);
  return error ? null : count;
}

export type FirmData = {
  firm: FirmInfo | null;
  employees: Employee[];
  conflicts: Conflict[];
  /** Çalışan kimliği → son seçim işleminin zamanı. */
  lastSelections: Map<string, string>;
};

async function loadEmployees(firmId: string): Promise<Employee[]> {
  const all: Employee[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("employees")
      .select(EMPLOYEE_COLUMNS)
      .eq("firm_id", firmId)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** Seçili firmanın kontenjanı, çalışanları, giriş çakışmaları ve son seçimleri. */
export async function loadFirmData(firmId: string): Promise<FirmData> {
  const [firm, employees, conflicts, last] = await Promise.all([
    supabase.from("firms").select("id, name, quota").eq("id", firmId).maybeSingle(),
    loadEmployees(firmId),
    supabase
      .from("employee_login_conflicts")
      .select("last_name_key, phone_last4, employee_ids")
      .eq("firm_id", firmId),
    supabase.from("employee_last_selection").select("employee_id, last_selected_at").eq("firm_id", firmId),
  ]);
  if (conflicts.error) throw conflicts.error;
  // Kontenjan okunamazsa liste yine gösterilir ("Kontenjan bilgisi alınamadı"); sınırı sunucu uygular
  // Son seçim yalnızca bilgi: okunamazsa liste yine gösterilir
  const lastSelections = new Map<string, string>();
  for (const r of last.data ?? []) {
    if (r.employee_id && r.last_selected_at) lastSelections.set(r.employee_id, r.last_selected_at);
  }
  return {
    firm:
      firm.data && !firm.error
        ? { id: firm.data.id, name: firm.data.name, quota: firm.data.quota ?? null }
        : null,
    employees,
    conflicts: conflicts.data,
    lastSelections,
  };
}

/**
 * One page of the cross-firm search (#101). The server matches the start of a first or last name, scopes
 * the rows to the caller's firms and caps the page, so no full list is downloaded.
 */
export async function searchEmployees(query: string, offset: number): Promise<SearchHit[]> {
  const { data, error } = await supabase.rpc("search_employees", {
    p_query: query,
    p_limit: SEARCH_PAGE_SIZE,
    p_offset: offset,
  });
  if (error) throw error;
  return data ?? [];
}

export async function createEmployee(firmId: string, input: EmployeeInput): Promise<void> {
  const { error } = await supabase.from("employees").insert({ firm_id: firmId, ...input });
  if (error) throw error;
}

export async function updateEmployee(id: string, input: EmployeeInput): Promise<void> {
  const { error } = await supabase.from("employees").update(input).eq("id", id);
  if (error) throw error;
}

/** Pasife alma / yeniden aktif etme. Aktif etmede kontenjan doluysa trigger `quota_exceeded` döner. */
export async function setEmployeeActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from("employees").update({ is_active: active }).eq("id", id);
  if (error) throw error;
}

/** KVKK silme talebi: ad, soyad ve son 4 hane silinir (yalnızca catering yöneticisi). */
export async function anonymizeEmployee(id: string): Promise<void> {
  const { error } = await supabase.rpc("anonymize_employee", { p_employee_id: id });
  if (error) throw error;
}

/** Önizleme (`dryRun`) ya da yazma; ikisi de aynı satırlarla, yazma tek transaction. */
export async function importEmployees(
  firmId: string,
  rows: EmployeeImportRow[],
  dryRun: boolean,
): Promise<EmployeeImportResult> {
  const { data, error } = await supabase.rpc("import_employees", {
    p_firm_id: firmId,
    p_rows: rows,
    p_dry_run: dryRun,
  });
  if (error) throw error;
  const result = data as EmployeeImportResult | null;
  if (!result || !Array.isArray(result.rows) || typeof result.summary !== "object") {
    throw new Error("import_employees: beklenmeyen dönüş");
  }
  return result;
}
