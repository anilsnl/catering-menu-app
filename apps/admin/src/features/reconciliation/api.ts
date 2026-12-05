// Mutabakat (#26) veri erişimi. Yetki RPC'de: catering admin her firma, firma yetkilisi yalnızca
// kendi firmaları (42501). Firma listesi yalnızca catering admin için okunur (RLS hepsini verir).
import { supabase } from "../../supabase.ts";
import type { Month, ReconRow } from "./report.ts";

export async function loadReport(firmId: string, month: Month): Promise<ReconRow[]> {
  const { data, error } = await supabase.rpc("monthly_reconciliation", {
    p_firm_id: firmId,
    p_month: `${month}-01`,
  });
  if (error) throw error;
  return data ?? [];
}

export async function loadFirms(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from("firms").select("id, name").order("name");
  if (error) throw error;
  return data ?? [];
}
