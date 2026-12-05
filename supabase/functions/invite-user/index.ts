// #6 Davet: catering admin, firma yetkilisini (ya da başka bir catering admin'i) e-postayla davet eder.
// Kullanıcı davet bağlantısından şifresini belirler. Yalnızca catering admin çağırabilir.
// Yalnızca hesabı olmayan kişi içindir; var olan hesap public.grant_admin ile eklenir (#70).
//
// Ortam değişkenleri (Supabase otomatik verir): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Tenant'a özel (provizyon sırasında function secret olarak yazılır, bkz. docs/tenant-onboarding.md):
//   ADMIN_URL       ör. https://admin.aromayemek.com  (CORS ve davet dönüş adresi)
//   TENANT_NAME     e-posta şablonunda görünen ad
//   DEFAULT_LOCALE  e-posta dili (tenant.json › i18n.defaultLocale)
//   LOCALES         virgülle ayrılmış desteklenen diller (tenant.json › i18n.locales)
//   DEV_ORIGINS     isteğe bağlı, virgülle ayrılmış yerel origin'ler (ör. http://localhost:5173)

import { createClient } from "@supabase/supabase-js";

type Role = "catering_admin" | "firm_admin";

const env = (key: string) => (Deno.env.get(key) ?? "").trim();

const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const ADMIN_URL = env("ADMIN_URL").replace(/\/+$/, "");
const TENANT_NAME = env("TENANT_NAME");
const DEFAULT_LOCALE = env("DEFAULT_LOCALE");
const LOCALES = env("LOCALES").split(",").map((l) => l.trim()).filter(Boolean);
const ALLOWED_ORIGINS = new Set(
  [ADMIN_URL, ...env("DEV_ORIGINS").split(",")].map((o) => o.trim()).filter(Boolean),
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function corsHeaders(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    Vary: "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(origin: string | null, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

type Input = { email: string; fullName: string; role: Role; firmId: string | null; locale: string };

function parseInput(raw: unknown): Input | string {
  if (!raw || typeof raw !== "object") return "invalid_body";
  const b = raw as Record<string, unknown>;

  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return "invalid_email";

  const fullName = typeof b.full_name === "string" ? b.full_name.trim() : "";
  if (fullName.length < 2 || fullName.length > 120) return "invalid_full_name";

  const role = b.role;
  if (role !== "catering_admin" && role !== "firm_admin") return "invalid_role";

  let firmId: string | null = null;
  if (role === "firm_admin") {
    if (typeof b.firm_id !== "string" || !UUID.test(b.firm_id)) return "invalid_firm_id";
    firmId = b.firm_id;
  }

  const locale = typeof b.locale === "string" && LOCALES.includes(b.locale) ? b.locale : DEFAULT_LOCALE;

  return { email, fullName, role, firmId, locale };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(origin, 405, { error: "method_not_allowed" });

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ADMIN_URL || !TENANT_NAME || !DEFAULT_LOCALE) {
    console.error("invite-user: missing environment variable");
    return json(origin, 500, { error: "not_configured" });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Çağıran: geçerli oturum + catering_admin profili
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(origin, 401, { error: "unauthorized" });
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return json(origin, 401, { error: "unauthorized" });

  const { data: callerProfile } = await admin
    .from("profiles")
    .select("role")
    .eq("user_id", caller.user.id)
    .maybeSingle();
  if (callerProfile?.role !== "catering_admin") return json(origin, 403, { error: "forbidden" });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(origin, 400, { error: "invalid_body" });
  }
  const input = parseInput(raw);
  if (typeof input === "string") return json(origin, 400, { error: input });

  if (input.firmId) {
    const { data: firm } = await admin.from("firms").select("id").eq("id", input.firmId).maybeSingle();
    if (!firm) return json(origin, 404, { error: "firm_not_found" });
  }

  // Davet e-postası şablonu bu alanları {{ .Data.* }} ile kullanır (supabase/templates/invite.html).
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(input.email, {
    data: { full_name: input.fullName, tenant_name: TENANT_NAME, locale: input.locale },
    redirectTo: `${ADMIN_URL}/auth/set-password`,
  });
  if (inviteError || !invited.user) {
    // Hesabı olan kişi davet edilmez, e-posta gitmez: istemci public.grant_admin ile ekler (#70).
    if (inviteError?.code === "email_exists" || inviteError?.status === 422) {
      return json(origin, 409, { error: "user_exists" });
    }
    console.error("invite-user: could not send the invite", inviteError?.code, inviteError?.message);
    return json(origin, 502, { error: "invite_failed" });
  }

  // Profil ve firma bağı tek işlemde yazılır; kayıtta (settings_audit) daveti yapan yönetici görünür (#70).
  const userId = invited.user.id;
  const { error: registerError } = await admin.rpc("register_invited_admin", {
    p_user_id: userId,
    p_role: input.role,
    p_full_name: input.fullName,
    p_firm_id: input.firmId,
    p_actor: caller.user.id,
  });

  if (registerError) {
    // Yarım kayıt bırakma: profil ya da firma bağı yazılamadıysa davet edilen kullanıcıyı sil.
    console.error("invite-user: could not write the profile", registerError.message);
    await admin.auth.admin.deleteUser(userId);
    return json(origin, 500, { error: "profile_failed" });
  }

  return json(origin, 201, { user_id: userId });
});
