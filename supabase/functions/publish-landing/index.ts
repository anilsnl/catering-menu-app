// #28 Publish the landing: triggers the landing build and, on success, writes the published snapshot
// and time (#29). Catering admin only.
// Trigger path (#30, open-questions 15): GitHub workflow_dispatch → deploy-tenant (landing only), or the
// Cloudflare deploy hook when one is configured. Token and hook URL are function secrets only; they
// never reach the client.
//
// Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase),
//   PUBLISH_GITHUB_TOKEN, PUBLISH_GITHUB_REPO, TENANT_SLUG  GitHub path (details: trigger.ts)
//   LANDING_DEPLOY_HOOK_URL  optional; deploy hook of a Git-connected Pages project
//   ADMIN_URL                for CORS (same as invite-user)
//   DEV_ORIGINS              optional, comma-separated local origins
// Secrets are written during provisioning: infra/scripts/provision-supabase.ts.

import { createClient } from "@supabase/supabase-js";
import { resolveTrigger, triggerBuild } from "./trigger.ts";

const env = (key: string) => (Deno.env.get(key) ?? "").trim();

const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const TRIGGER = resolveTrigger(env);
const ADMIN_URL = env("ADMIN_URL").replace(/\/+$/, "");
const ALLOWED_ORIGINS = new Set(
  [ADMIN_URL, ...env("DEV_ORIGINS").split(",")].map((o) => o.trim()).filter(Boolean),
);
// Prevent rapid repeats: the landing build and deploy take about a minute.
const MIN_INTERVAL_MS = 60_000;

function corsHeaders(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    Vary: "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(origin: string | null, status: number, body: unknown, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json", ...extra },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(origin, 405, { error: "method_not_allowed" });

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !TRIGGER.ok) {
    console.error(
      "publish-landing: missing or invalid environment variable",
      TRIGGER.ok ? "" : TRIGGER.problem,
    );
    return json(origin, 500, { error: "not_configured" });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(origin, 401, { error: "unauthorized" });
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return json(origin, 401, { error: "unauthorized" });
  const { data: profile } = await admin.from("profiles").select("role").eq("user_id", caller.user.id)
    .maybeSingle();
  if (profile?.role !== "catering_admin") return json(origin, 403, { error: "forbidden" });

  const { data: settings } = await admin.from("landing_settings").select("last_published_at").eq("id", true)
    .maybeSingle();
  const last = settings?.last_published_at ? Date.parse(settings.last_published_at) : 0;
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) {
    const retryAfter = Math.ceil(wait / 1000);
    return json(origin, 429, { error: "too_soon", retry_after: retryAfter }, {
      "Retry-After": String(retryAfter),
    });
  }

  // The error code name is kept for backward compatibility (the client dictionary expects this key).
  const build = await triggerBuild(TRIGGER.trigger);
  if (!build.ok) {
    console.error("publish-landing: could not trigger the build", TRIGGER.trigger.kind, build.status);
    return json(origin, 502, { error: "deploy_hook_failed" });
  }

  // Published snapshot (#29): the build reads only this snapshot through `landing_content()`. The
  // build needs at least tens of seconds after the trigger (runner start, install) before it reads
  // content, so this single RPC lands well before that. Writing it only after a successful trigger
  // keeps a failed trigger from both changing the snapshot and starting the 60 s cooldown.
  const { data: publishedAt, error: markError } = await admin.rpc("mark_landing_published");
  if (markError) {
    // The build started but the snapshot was not written: the build re-renders the previous
    // publication (harmless). The user retries; no publish time was written, so no 60 s wait.
    console.error("publish-landing: could not write the published snapshot", markError.message);
    return json(origin, 500, { error: "publish_failed" });
  }
  return json(origin, 202, { ok: true, published_at: publishedAt ?? new Date().toISOString() });
});
