export { createSupabase, type AuthChangeEvent, type CmaClient, type Session } from "./client";
export type { Database, Json, Tables, TablesInsert, TablesUpdate } from "./database.types";

/** Çevrilebilir alan: {"tr": "...", "en": "..."}. Eksik dilde varsayılan dile düşer. */
export type I18nText = Partial<Record<string, string>>;

/** Hata ipuçları (Postgres `hint`), arayüzde çevrilmiş mesaja eşlenir. */
export const dbErrorHints = [
  "quota_exceeded",
  "quota_below_active",
  "day_outside_week",
  "category_mismatch",
  "inactive",
  "closed_day",
  "cutoff_passed",
  "not_on_menu",
  "not_open_yet",
  // #70 yönetici yönetimi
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
  // #14 haftalık menü
  "menu_locked",
  "menu_published",
  "week_not_empty",
  "source_empty",
  // #12 yemek kütüphanesi
  "dish_inactive",
  // #77 firma kodu
  "short_code_readonly",
  // #100 geçmiş gün kilidi
  "past_day",
  // #151 a day's open/closed state locks at its first cutoff
  "day_locked",
  // #99 firma adresi kilidi
  "slug_readonly",
  // #152 anonymized employees are read-only; anonymized_at is written only by anonymize_employee
  "anonymized_readonly",
  // #144 sign_out_employee (with "not_found" above)
  "forbidden",
] as const;
export type DbErrorHint = (typeof dbErrorHints)[number];

/** `grant_admin` dönüşü: hesabı yoksa davet Edge Function'ından gönderilir (#70). */
export type GrantAdminResult =
  { status: "linked" | "restored"; user_id: string } | { status: "invite_required" };

/** `deactivate_dish` dönüşü (#80). */
export type DeactivateDishResult = { removed_items: number; removed_selections: number; kept_locked: number };

/** Çalışan RPC'lerinin hata kodları (`{ ok: false, error }`). ADR 0003. */
export const employeeErrors = [
  "invalid_credentials",
  "locked",
  "session_invalid",
  "invalid",
  "inactive",
  "closed_day",
  "cutoff_passed",
  "not_on_menu",
  "not_open_yet",
] as const;
export type EmployeeError = (typeof employeeErrors)[number];

type Fail<E extends EmployeeError> = { ok: false; error: E };

/** `employee_login` dönüşü. `locked` ise `retry_after` saniye cinsindendir. */
export type EmployeeLoginResult =
  | {
      ok: true;
      token: string;
      expires_at: string;
      employee: { id: string; first_name: string; last_name: string };
      firm: { id: string; name: string; slug: string; logo_path: string | null };
    }
  | Fail<"invalid_credentials">
  | (Fail<"locked"> & { retry_after: number });

export type EmployeeDish = {
  id: string;
  name_i18n: I18nText;
  description_i18n: I18nText;
  image_path: string | null;
  tags: string[];
  allergens: string[];
};

/** A choice removed by a menu change: the dish is no longer on that day's menu, so the employee can choose again. */
export type EmployeeRemovedSelection = {
  category_id: number;
  dish: { id: string; name_i18n: I18nText };
  removed_at: string;
};

/** `employee_week` dönüşü: firmanın paketinin yayınlanmış haftalık menüsü ve çalışanın seçimleri. */
export type EmployeeWeekResult =
  | {
      ok: true;
      week_start: string;
      categories: {
        id: number;
        key: string;
        name_i18n: I18nText;
        option_count: number;
        pick_count: number;
      }[];
      days: {
        day: string;
        is_open: boolean;
        deadline: string;
        items: { category_id: number; dish: EmployeeDish }[];
        /** Choices that count: on the published menu, on a service day (#151). */
        selections: { category_id: number; dish_id: string }[];
        /**
         * Choices an admin's menu change removed while the day was still open (#151). Shown until the employee
         * chooses again in that category or clears it (`employee_select` with a null dish), or the cutoff passes.
         */
        removed_selections: EmployeeRemovedSelection[];
      }[];
    }
  | Fail<"session_invalid">;

/** `employee_select` dönüşü. */
export type EmployeeSelectResult =
  | { ok: true }
  | Fail<
      | "session_invalid"
      | "invalid"
      | "inactive"
      | "closed_day"
      | "cutoff_passed"
      | "not_on_menu"
      | "not_open_yet"
    >;

/** `import_employees` satır girdisi. Telefonun yalnızca son 4 hanesi gönderilir (ADR 0002); `phone` alanı reddedilir. */
export type EmployeeImportRow = { first_name: string; last_name: string; last4: string };

export type EmployeeImportStatus =
  "insert" | "reactivate" | "exists" | "duplicate" | "invalid" | "quota_exceeded";

/** `import_employees` dönüşü: önce `p_dry_run = true` ile önizleme, onaydan sonra aynı satırlarla yazma. */
export type EmployeeImportResult = {
  dry_run: boolean;
  summary: Record<EmployeeImportStatus, number>;
  rows: {
    row: number;
    status: EmployeeImportStatus;
    reason?: "login_conflict" | "first_name" | "last_name" | "last4" | "full_phone_not_allowed" | "row";
    employee_id?: string;
  }[];
};

/** Excel'deki telefon hücresinden son 4 haneyi ayırır; tam numara sunucuya gönderilmez. 4 haneden azsa null. */
export function phoneLast4(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/** `firm_login_info` dönüşü: menü giriş ekranı, oturum açmadan (#20). */
export type FirmLoginInfo =
  | { ok: true; firm: { name: string; slug: string; logo_path: string | null }; kvkk_url: string | null }
  | { ok: false; error: "invalid" }
  | { ok: false; error: "inactive"; firm: { name: string } };

/**
 * `firm_code_login` dönüşü: firma kodundan giriş adresi, oturum açmadan (#77). Başarılıysa istemci
 * `/<slug>?q=<qr_token>` adresine gider. Hata biçimi `firm_login_info` ile aynı; ek olarak IP başına
 * hatalı deneme sınırı (`locked`, `retry_after` saniye).
 */
export type FirmCodeLogin =
  | { ok: true; slug: string; qr_token: string }
  | { ok: false; error: "invalid" }
  | { ok: false; error: "inactive"; firm: { name: string } }
  | { ok: false; error: "locked"; retry_after: number };

/** `rotate_firm_qr` dönüşü: yeni QR token ve yeni firma kodu; eskileri geçersiz (#15, #77). */
export type RotateFirmQrResult = { qr_token: string; short_code: string };
