import { createClient, type AuthChangeEvent, type Session, type SupabaseClient } from "@supabase/supabase-js";

export type { AuthChangeEvent, Session };
import type { Database } from "./database.types";

export type CmaClient = SupabaseClient<Database>;

/**
 * Tipli Supabase istemcisi. Yalnızca publishable (anon) key alır: yetki RLS ve veritabanı
 * fonksiyonlarındadır. Secret/service role key'in istemciye girmemesi build'de denetlenir:
 * tenant.json şeması (`@cma/config`) ve çıktı taraması (`tenantPlugin`, `pnpm check:bundle`).
 */
export function createSupabase(
  config: { url: string; anonKey: string },
  options: { persistSession?: boolean } = {},
): CmaClient {
  const persistSession = options.persistSession ?? true;
  return createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession, autoRefreshToken: persistSession, detectSessionInUrl: persistSession },
  });
}
