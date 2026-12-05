// Menü uygulamasının sunucuyla tek bağı: veritabanı RPC'leri (ADR 0003). Yetki ve deneme sınırı sunucuda.
import type {
  EmployeeLoginResult,
  EmployeeSelectResult,
  EmployeeWeekResult,
  FirmCodeLogin,
} from "@cma/supabase";
import { createRpc } from "@cma/supabase/rpc";
import tenant from "virtual:tenant";
import { createSessionStore } from "./session.ts";

const rpc = createRpc(tenant.supabase);

export const sessions = createSessionStore({ local: localStorage, tab: sessionStorage });

/** `firm_login_info` dönüşü (#20). */
export type FirmLoginInfo =
  | { ok: true; firm: { name: string; slug: string; logo_path: string | null }; kvkk_url: string | null }
  | { ok: false; error: "invalid" }
  | { ok: false; error: "inactive"; firm: { name: string } };

export const firmLoginInfo = (slug: string, qr: string | null, signal?: AbortSignal) =>
  rpc<FirmLoginInfo>("firm_login_info", { p_slug: slug, p_qr_token: qr }, { signal });

/** Firma kodundan giriş adresi (#77). Kod istemcide normalize edilmiş olarak gönderilir; sunucu yine normalize eder. */
export const firmCodeLogin = (code: string, signal?: AbortSignal) =>
  rpc<FirmCodeLogin>("firm_code_login", { p_code: code }, { signal });

export const employeeLogin = (args: {
  slug: string;
  qr: string;
  lastName: string;
  last4: string;
  remember: boolean;
}) =>
  rpc<EmployeeLoginResult>("employee_login", {
    p_firm_slug: args.slug,
    p_qr_token: args.qr,
    p_last_name: args.lastName,
    p_last4: args.last4,
    p_remember: args.remember,
  });

export const employeeLogout = (token: string) => rpc<{ ok: boolean }>("employee_logout", { p_token: token });

/** Firmanın paketinin yayınlanmış haftası ve çalışanın seçimleri. Gün, sunucuda haftanın pazartesisine yuvarlanır. */
export const employeeWeek = (token: string, day: string, signal?: AbortSignal) =>
  rpc<EmployeeWeekResult>("employee_week", { p_token: token, p_week_start: day }, { signal });

/** Seçim yap, değiştir ya da kaldır (`dishId` null). Kapanış, servis günü, hafta ve menü sunucuda denetlenir. */
export const employeeSelect = (token: string, day: string, categoryId: number, dishId: string | null) =>
  rpc<EmployeeSelectResult>("employee_select", {
    p_token: token,
    p_day: day,
    p_category_id: categoryId,
    p_dish_id: dishId,
  });
