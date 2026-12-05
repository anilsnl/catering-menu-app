// The menu app's only link to the server: database RPCs (ADR 0003). Authorization and attempt limits are on the server.
import { safeStorage } from "@cma/config/storage";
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

// Never throws: with storage blocked by the browser, sessions and the QR token last for this page load (#166)
const deviceStorage = safeStorage("local");
export const sessions = createSessionStore({ local: deviceStorage, tab: safeStorage("session") });

/**
 * The device keeps a session ("remember me") and the QR token beyond this page load; false when the browser blocks
 * site data (#166).
 */
export const canRemember = deviceStorage.persistent;

/** `firm_login_info` result (#20). */
export type FirmLoginInfo =
  | { ok: true; firm: { name: string; slug: string; logo_path: string | null }; kvkk_url: string | null }
  | { ok: false; error: "invalid" }
  | { ok: false; error: "inactive"; firm: { name: string } };

export const firmLoginInfo = (slug: string, qr: string | null, signal?: AbortSignal) =>
  rpc<FirmLoginInfo>("firm_login_info", { p_slug: slug, p_qr_token: qr }, { signal });

/** Sign-in address from a firm code (#77). The client sends the code normalized; the server normalizes it again. */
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

/** The published week of the firm's package and the employee's selections. The server rounds the day to its Monday. */
export const employeeWeek = (token: string, day: string, signal?: AbortSignal) =>
  rpc<EmployeeWeekResult>("employee_week", { p_token: token, p_week_start: day }, { signal });

/** Make, change or remove (`dishId` null) a selection. Cutoff, service day, week and menu are checked on the server. */
export const employeeSelect = (token: string, day: string, categoryId: number, dishId: string | null) =>
  rpc<EmployeeSelectResult>("employee_select", {
    p_token: token,
    p_day: day,
    p_category_id: categoryId,
    p_dish_id: dishId,
  });
