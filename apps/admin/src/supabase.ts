import { createSupabase } from "@cma/supabase";
import tenant from "virtual:tenant";

/** Tek istemci: tenant.json'daki adres ve publishable key. Oturum Supabase Auth deposunda. */
export const supabase = createSupabase(tenant.supabase);
