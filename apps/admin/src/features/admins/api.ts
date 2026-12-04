// Yöneticiler ekranının veri erişimi (#70). Hepsi yalnızca catering yöneticisine açık (RPC'lerde 42501);
// `profiles` ve `firm_admins`'e doğrudan yazılmaz. Sözleşme: docs/plans/2026-12-04-yonetici-yonetimi.md.
import type { GrantAdminResult } from "@cma/supabase";
import type { Role } from "../../navigation.ts";
import { supabase } from "../../supabase.ts";
import { parseGrantResult, type AdminUser, type Firm, type InviteResult } from "./logic.ts";

export async function loadAdmins(): Promise<{ users: AdminUser[]; firms: Firm[] }> {
  const [users, firms] = await Promise.all([
    supabase.rpc("admin_users"),
    supabase.from("firms").select("id, name").order("name"),
  ]);
  if (users.error) throw users.error;
  if (firms.error) throw firms.error;
  return { users: users.data, firms: firms.data };
}

/** Hesabı olan kişiyi ekler ya da davet gerektiğini söyler (`invite_required`). */
export async function grantAdmin(input: {
  email: string;
  role: Role;
  firmId?: string | null;
  fullName?: string | null;
}): Promise<GrantAdminResult> {
  const { data, error } = await supabase.rpc("grant_admin", {
    p_email: input.email,
    p_role: input.role,
    ...(input.firmId ? { p_firm_id: input.firmId } : {}),
    ...(input.fullName ? { p_full_name: input.fullName } : {}),
  });
  if (error) throw error;
  return parseGrantResult(data);
}

/** Hesabı olmayan kişiye davet e-postası (Edge Function). 409 `user_exists`: hesap bu arada açılmış. */
export async function inviteUser(input: {
  email: string;
  fullName: string;
  role: Role;
  firmId: string | null;
  locale: string;
}): Promise<InviteResult> {
  const { error } = await supabase.functions.invoke("invite-user", {
    body: {
      email: input.email,
      full_name: input.fullName,
      role: input.role,
      ...(input.firmId ? { firm_id: input.firmId } : {}),
      locale: input.locale,
    },
  });
  if (!error) return { ok: true };
  // FunctionsHttpError: `context` yanıtın kendisi; gövde `{ error: "<kod>" }`
  const response = (error as { context?: unknown }).context;
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return { ok: false, status: response.status, code: typeof body?.error === "string" ? body.error : null };
  }
  throw error;
}

export async function revokeFirmAdmin(userId: string, firmId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_firm_admin", { p_user_id: userId, p_firm_id: firmId });
  if (error) throw error;
}

export async function removeAdmin(userId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_admin", { p_user_id: userId });
  if (error) throw error;
}
