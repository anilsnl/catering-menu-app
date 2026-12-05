// #28 Landing'i yayınla: landing build'ini tetikler, başarılıysa yayın kopyasını ve zamanını yazar (#29).
// Yalnızca catering admin.
// Tetikleme yolu (#30, open-questions 15): GitHub workflow_dispatch → deploy-tenant (yalnızca landing);
// Cloudflare deploy hook'u tanımlıysa o. Token ve hook URL'si yalnızca function secret'ı; istemciye gitmez.
//
// Ortam değişkenleri: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Supabase verir),
//   PUBLISH_GITHUB_TOKEN, PUBLISH_GITHUB_REPO, TENANT_SLUG  GitHub yolu (ayrıntı: trigger.ts)
//   LANDING_DEPLOY_HOOK_URL  isteğe bağlı; Git'e bağlı Pages projesinin deploy hook'u
//   ADMIN_URL                CORS için (invite-user ile aynı)
//   DEV_ORIGINS              isteğe bağlı, virgülle ayrılmış yerel origin'ler
// Secret'lar provizyonda yazılır: infra/scripts/provision-supabase.ts.

import { createClient } from '@supabase/supabase-js';
import { resolveTrigger, triggerBuild } from './trigger.ts';

const env = (key: string) => (Deno.env.get(key) ?? '').trim();

const SUPABASE_URL = env('SUPABASE_URL');
const SERVICE_ROLE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const TRIGGER = resolveTrigger(env);
const ADMIN_URL = env('ADMIN_URL').replace(/\/+$/, '');
const ALLOWED_ORIGINS = new Set(
  [ADMIN_URL, ...env('DEV_ORIGINS').split(',')].map((o) => o.trim()).filter(Boolean),
);
// Art arda basmayı engelle: landing build'i ve deploy'u ~1 dk sürer.
const MIN_INTERVAL_MS = 60_000;

function corsHeaders(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    Vary: 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(origin: string | null, status: number, body: unknown, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json', ...extra },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json(origin, 405, { error: 'method_not_allowed' });

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !TRIGGER.ok) {
    console.error('publish-landing: eksik ya da geçersiz ortam değişkeni', TRIGGER.ok ? '' : TRIGGER.problem);
    return json(origin, 500, { error: 'not_configured' });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(origin, 401, { error: 'unauthorized' });
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return json(origin, 401, { error: 'unauthorized' });
  const { data: profile } = await admin.from('profiles').select('role').eq('user_id', caller.user.id).maybeSingle();
  if (profile?.role !== 'catering_admin') return json(origin, 403, { error: 'forbidden' });

  const { data: settings } = await admin.from('landing_settings').select('last_published_at').eq('id', true).maybeSingle();
  const last = settings?.last_published_at ? Date.parse(settings.last_published_at) : 0;
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) {
    const retryAfter = Math.ceil(wait / 1000);
    return json(origin, 429, { error: 'too_soon', retry_after: retryAfter }, { 'Retry-After': String(retryAfter) });
  }

  // Hata kodu adı geriye uyum için korunur (istemci sözlüğü bu anahtarı bekler).
  const build = await triggerBuild(TRIGGER.trigger);
  if (!build.ok) {
    console.error('publish-landing: build tetiklenemedi', TRIGGER.trigger.kind, build.status);
    return json(origin, 502, { error: 'deploy_hook_failed' });
  }

  // Yayın kopyası (#29): build `landing_content()` ile yalnızca bu kopyayı okur. Build'in o adıma
  // gelmesi tetiklemeden sonra en az birkaç on saniye sürdüğü için kopya ondan önce yazılmış olur.
  const { data: publishedAt, error: markError } = await admin.rpc('mark_landing_published');
  if (markError) {
    // Build başladı ama kopya yazılamadı: build önceki yayını yeniden basar (zararsız). Kullanıcı
    // tekrar dener; yayın zamanı yazılmadığı için 60 sn beklemesi gerekmez.
    console.error('publish-landing: yayın kopyası yazılamadı', markError.message);
    return json(origin, 500, { error: 'publish_failed' });
  }
  return json(origin, 202, { ok: true, published_at: publishedAt ?? new Date().toISOString() });
});
