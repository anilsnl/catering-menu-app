// Yöneticiler ekranının saf mantığı (#70): hata eşleme, ekleme akışı, form doğrulaması, liste.
// Kurallar veritabanında (docs/architecture.md › Yönetici yönetimi); burası yalnızca deneyim.
import type { DbErrorHint, GrantAdminResult } from "@cma/supabase";
import type { Role } from "../../navigation.ts";

/** `admin_users()` satırı. */
export type AdminUser = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  firm_ids: string[];
  created_at: string;
  last_sign_in_at: string | null;
  /** Henüz hiç giriş yapmadı (davet bekliyor). */
  pending: boolean;
};

export type Firm = { id: string; name: string };

const E = "admin.admins.errors.";

/** Yönetici RPC'lerinin hata ipuçları; her biri `admin.admins.errors.<hint>` metnine eşlenir. */
export const ADMIN_HINTS = [
  "invalid",
  "not_found",
  "firm_not_found",
  "already_member",
  "is_catering_admin",
  "role_conflict",
  "not_member",
  "not_firm_admin",
  "self",
  "last_catering_admin",
] as const satisfies readonly DbErrorHint[];

const HINTS: ReadonlySet<string> = new Set(ADMIN_HINTS);

/** Postgres hatası (`hint`, `code`) → sözlük anahtarı. */
export function errorKey(error: unknown): string {
  const e = (error ?? {}) as { hint?: string | null; code?: string };
  if (e.hint && HINTS.has(e.hint)) return `${E}${e.hint}`;
  if (e.code === "42501") return `${E}forbidden`;
  return `${E}generic`;
}

/** `invite-user` hata kodu (`{ error }`) ve durum → sözlük anahtarı. */
export function inviteErrorKey(code: string | null, status: number): string {
  if (code === "invalid_email" || code === "invalid_full_name" || code === "firm_not_found") return E + code;
  if (code === "invite_failed") return `${E}invite_failed`;
  if (code?.startsWith("invalid")) return `${E}invalid`;
  if (status === 401 || status === 403) return `${E}forbidden`;
  return `${E}generic`;
}

/** `grant_admin` jsonb dönüşünü doğrular. */
export function parseGrantResult(data: unknown): GrantAdminResult {
  const d = (data ?? {}) as { status?: unknown; user_id?: unknown };
  if (d.status === "invite_required") return { status: "invite_required" };
  if ((d.status === "linked" || d.status === "restored") && typeof d.user_id === "string") {
    return { status: d.status, user_id: d.user_id };
  }
  throw new Error("grant_admin: beklenmeyen dönüş");
}

export type InviteResult = { ok: true } | { ok: false; status: number; code: string | null };

export type AddOutcome = { ok: true; status: "linked" | "restored" | "invited" } | { ok: false; key: string };

/**
 * Ekleme akışı: önce `grant_admin` (hesabı olanı ekler, davet göndermez). Hesap yoksa `invite-user`.
 * Davet 409 `user_exists` dönerse (bu arada hesap açılmış) `grant_admin` bir kez daha denenir; yine
 * davet isterse döngüye girilmez.
 */
export async function runAddFlow(deps: {
  grant: () => Promise<GrantAdminResult>;
  invite: () => Promise<InviteResult>;
}): Promise<AddOutcome> {
  const grant = async (): Promise<GrantAdminResult | { error: string }> => {
    try {
      return await deps.grant();
    } catch (e) {
      return { error: errorKey(e) };
    }
  };
  const done = (r: GrantAdminResult | { error: string }, retried: boolean): AddOutcome | null => {
    if ("error" in r) return { ok: false, key: r.error };
    if (r.status !== "invite_required") return { ok: true, status: r.status };
    return retried ? { ok: false, key: `${E}generic` } : null;
  };

  const first = done(await grant(), false);
  if (first) return first;

  let invited: InviteResult;
  try {
    invited = await deps.invite();
  } catch {
    return { ok: false, key: `${E}generic` };
  }
  if (invited.ok) return { ok: true, status: "invited" };
  if (invited.status === 409 && invited.code === "user_exists") {
    return done(await grant(), true) ?? { ok: false, key: `${E}generic` };
  }
  return { ok: false, key: inviteErrorKey(invited.code, invited.status) };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AddForm = { email: string; fullName: string; firmId: string };
export type AddErrors = { email: boolean; fullName: boolean; firm: boolean };

/** Sunucuyla aynı kurallar: e-posta biçimi (≤ 254), ad 2–120 karakter, firma yetkilisinde firma. */
export function validateAddForm(
  form: AddForm,
  role: Role,
):
  | { ok: true; value: { email: string; fullName: string; firmId: string | null } }
  | { ok: false; errors: AddErrors } {
  const email = form.email.trim().toLowerCase();
  const fullName = form.fullName.trim();
  const errors: AddErrors = {
    email: !EMAIL.test(email) || email.length > 254,
    fullName: fullName.length < 2 || fullName.length > 120,
    firm: role === "firm_admin" && !form.firmId,
  };
  if (errors.email || errors.fullName || errors.firm) return { ok: false, errors };
  return { ok: true, value: { email, fullName, firmId: role === "firm_admin" ? form.firmId : null } };
}

export const byRole = (users: readonly AdminUser[], role: Role) => users.filter((u) => u.role === role);

/** `?firma=<id>`: yalnızca o firmanın yetkilileri; filtre yoksa liste aynen. */
export const filterByFirm = <U extends Pick<AdminUser, "firm_ids">>(
  users: readonly U[],
  firmId: string | null,
) => (firmId ? users.filter((u) => u.firm_ids.includes(firmId)) : users);

/**
 * Yetkiyi kaldırma neden kapalı? Kendi satırında kaldırma yok; son catering yöneticisi kaldırılamaz.
 * Sunucu ikisini de ayrıca reddeder (`self`, `last_catering_admin`).
 */
export function removeBlock(person: AdminUser, meId: string, cateringCount: number): "self" | "last" | null {
  if (person.user_id === meId) return "self";
  if (person.role === "catering_admin" && cateringCount <= 1) return "last";
  return null;
}
