// Ayarlar formları (#19): doğrulama ve yalnızca değişen kolonların yaması. Sınırlar
// veritabanındaki check kısıtlarıyla aynı (`tenant_settings`); sunucu yine de denetler.
import type { TablesUpdate } from "@cma/supabase";

export type Settings = {
  default_cutoff_time: string;
  default_workdays: number[];
  login_max_attempts: number;
  login_lock_minutes: number;
  kvkk_url: string | null;
  selection_retention_months: number;
};

export type Patch = TablesUpdate<"tenant_settings">;

export type DefaultsDraft = { workdays: number[]; cutoff: string; attempts: string; lockMinutes: string };
export type PrivacyDraft = { kvkkUrl: string; retention: string };

/** Hata: alan adı → `admin.settings.errors.<anahtar>` */
type Errors<T> = Partial<Record<keyof T, string>>;

export const LIMITS = {
  attempts: [1, 50],
  lockMinutes: [1, 1440],
  retention: [1, 120],
} as const;

/** `10:30:00` → `10:30` */
export const hhmm = (time: string) => time.slice(0, 5);

/** 1–7 arası, tekil, sıralı. */
export const sortedDays = (days: readonly number[]) =>
  [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);

function intIn(value: string, [min, max]: readonly [number, number]): number | null {
  const v = value.trim();
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
}

const sameDays = (a: readonly number[], b: readonly number[]) =>
  sortedDays(a).join(",") === sortedDays(b).join(",");

export const defaultsDraft = (s: Settings): DefaultsDraft => ({
  workdays: sortedDays(s.default_workdays),
  cutoff: hhmm(s.default_cutoff_time),
  attempts: String(s.login_max_attempts),
  lockMinutes: String(s.login_lock_minutes),
});

export function validateDefaults(
  s: Settings,
  d: DefaultsDraft,
): { errors: Errors<DefaultsDraft>; patch: Patch } {
  const errors: Errors<DefaultsDraft> = {};
  const workdays = sortedDays(d.workdays);
  if (!workdays.length) errors.workdays = "workdays";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.cutoff)) errors.cutoff = "cutoff";
  const attempts = intIn(d.attempts, LIMITS.attempts);
  if (attempts === null) errors.attempts = "attempts";
  const lock = intIn(d.lockMinutes, LIMITS.lockMinutes);
  if (lock === null) errors.lockMinutes = "lockMinutes";
  if (Object.keys(errors).length) return { errors, patch: {} };

  const patch: Patch = {};
  if (!sameDays(workdays, s.default_workdays)) patch.default_workdays = workdays;
  if (d.cutoff !== hhmm(s.default_cutoff_time)) patch.default_cutoff_time = d.cutoff;
  if (attempts !== s.login_max_attempts) patch.login_max_attempts = attempts!;
  if (lock !== s.login_lock_minutes) patch.login_lock_minutes = lock!;
  return { errors, patch };
}

export const privacyDraft = (s: Settings): PrivacyDraft => ({
  kvkkUrl: s.kvkk_url ?? "",
  retention: String(s.selection_retention_months),
});

/** Menü giriş ekranı yalnızca https bağlantı gösterir; burada da yalnızca https kabul edilir. */
function httpsUrl(value: string): boolean {
  if (value.length > 500 || /\s/.test(value)) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
}

export function validatePrivacy(
  s: Settings,
  d: PrivacyDraft,
): { errors: Errors<PrivacyDraft>; patch: Patch } {
  const errors: Errors<PrivacyDraft> = {};
  const url = d.kvkkUrl.trim();
  if (url && !httpsUrl(url)) errors.kvkkUrl = "kvkkUrl";
  const retention = intIn(d.retention, LIMITS.retention);
  if (retention === null) errors.retention = "retention";
  if (Object.keys(errors).length) return { errors, patch: {} };

  const patch: Patch = {};
  const nextUrl = url || null;
  if (nextUrl !== (s.kvkk_url ?? null)) patch.kvkk_url = nextUrl;
  if (retention !== s.selection_retention_months) patch.selection_retention_months = retention!;
  return { errors, patch };
}
