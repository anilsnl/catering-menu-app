// Menü uygulamasının sunucuyla tek bağı: veritabanı RPC'leri (ADR 0003). Yetki ve deneme sınırı sunucuda.
import type { EmployeeLoginResult } from "@cma/supabase";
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
