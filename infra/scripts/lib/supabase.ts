// #31 Supabase provizyonu: migration'lar, bucket kontrolü, Auth ayarları, function secret'ları,
// Edge Function deploy'u ve ilk catering yöneticisi. Management API (okuma, secret, Auth) + Supabase CLI ≥ 3
// (`link`, `db push --remote`, `functions deploy`).
//
// Idempotent: bekleyen migration'lar uzak geçmişle karşılaştırılır, yoksa CLI hiç çağrılmaz; secret'lar
// SHA-256 özetiyle karşılaştırılır, yalnızca değişen yazılır; Auth yalnızca farklı alanlarla PATCH'lenir;
// yönetici varsa davet atlanır. Fonksiyonlar her çalıştırmada yeniden deploy edilir (kod değişmiş olabilir).
// Secret'lar ortam değişkeninden okunur, CLI'ya yalnızca ortamla geçer, çıktının her satırı maskelenir.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CliRunner } from "./cli.ts";
import { ApiError, createClient, describeBody, jsonApi, type FetchLike, type JsonApi } from "./http.ts";
import type { Logger } from "./log.ts";
import { adminUrl, type TenantConfig } from "./tenant.ts";

export type { CliRunner };

export const MANAGEMENT_API = "https://api.supabase.com";
export const ALL_STEPS = ["migrations", "storage", "auth", "secrets", "functions", "admin"] as const;
export type SupabaseStep = (typeof ALL_STEPS)[number];
export const PUBLISH_EVENTS = ["repository_dispatch", "workflow_dispatch"];

export type SupabaseEnv = {
  /** SUPABASE_ACCESS_TOKEN: Management API ve CLI. */
  accessToken: string;
  /** SUPABASE_DB_PASSWORD: yalnızca bekleyen migration varsa gerekir. */
  dbPassword?: string;
  /** PUBLISH_GITHUB_TOKEN: landing "Yayınla" (function secret'ına yazılır). */
  publishToken?: string;
  /** PUBLISH_GITHUB_EVENT: workflow_dispatch (varsayılan, #95) | repository_dispatch. */
  publishEvent?: string;
  /** LANDING_DEPLOY_HOOK_URL: opsiyonel, Git'e bağlı Pages projesi. */
  deployHookUrl?: string;
  /** SUPABASE_SERVICE_ROLE_KEY: verilmezse Management API'den okunur (log'a yazılmaz). */
  serviceRoleKey?: string;
};

export type SupabaseOptions = {
  tenant: TenantConfig;
  repoRoot: string;
  env: SupabaseEnv;
  /** owner/repo (PUBLISH_GITHUB_REPO). */
  repo?: string;
  admin?: { email: string; name: string };
  steps: readonly SupabaseStep[];
  dryRun: boolean;
  log: Logger;
  cli: CliRunner;
  fetch?: FetchLike;
};

export type SupabaseResult = { exitCode: 0 | 1 | 2 | 3 };

/** Adımı durduran hata. 1 hata, 2 yetki/yapılandırma, 3 uzak durumla çakışma. */
class StepError extends Error {
  readonly exitCode: 1 | 2 | 3;
  constructor(exitCode: 1 | 2 | 3, message: string) {
    super(message);
    this.exitCode = exitCode;
  }
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/** `supabase/migrations/<sürüm>_<ad>.sql`, sürüme göre sıralı. */
export function localMigrations(repoRoot: string): { version: string; name: string }[] {
  return readdirSync(join(repoRoot, "supabase/migrations"))
    .map((f) => f.match(/^(\d{14})_(.+)\.sql$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ version: m[1]!, name: m[2]! }))
    .sort((a, b) => a.version.localeCompare(b.version));
}

/** Migration'lardaki `insert into storage.buckets` ifadelerinden bucket adları (#8, tek kaynak). */
export function expectedBuckets(repoRoot: string): string[] {
  const ids = new Set<string>();
  const dir = join(repoRoot, "supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
    const sql = readFileSync(join(dir, f), "utf8");
    for (const stmt of sql.matchAll(/insert\s+into\s+storage\.buckets[\s\S]*?;/gi))
      for (const t of stmt[0].matchAll(/\(\s*'([a-z0-9-]+)'\s*,\s*'[^']*'\s*,\s*(?:true|false)/gi))
        ids.add(t[1]!);
  }
  return [...ids];
}

/** Deploy edilecek Edge Function'lar: `supabase/functions/<ad>/index.ts` (`_` ile başlayanlar ortak kod). */
export function localFunctions(repoRoot: string): string[] {
  const dir = join(repoRoot, "supabase/functions");
  return readdirSync(dir)
    .filter((d) => !d.startsWith("_") && existsSync(join(dir, d, "index.ts")))
    .sort();
}

/** Auth'ta olması gereken değerler. Mevcut izinli yönlendirmeler korunur. */
export function desiredAuth(t: TenantConfig, repoRoot: string, current: Record<string, unknown>) {
  const admin = adminUrl(t);
  const allow = String(current.uri_allow_list ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const need = `${admin}/**`;
  const config = readFileSync(join(repoRoot, "supabase/config.jsonc"), "utf8");
  const minLength = Number(config.match(/"minimum_password_length":\s*(\d+)/)?.[1] ?? 10);
  const templates = join(repoRoot, "supabase/templates");
  const subjects = JSON.parse(readFileSync(join(templates, "subjects.json"), "utf8")) as Record<
    string,
    Record<string, string>
  >;
  const subject = (kind: string) => {
    const text = subjects[kind]?.[t.i18n.defaultLocale] ?? subjects[kind]?.tr;
    if (!text) throw new StepError(2, `supabase/templates/subjects.json › ${kind} eksik`);
    return text.replace("{tenant}", t.name);
  };
  // Baştaki geliştirici notu (<!-- ... -->) e-postaya girmez.
  const template = (file: string) =>
    readFileSync(join(templates, file), "utf8").replace(/^\s*<!--[\s\S]*?-->\s*/, "");
  return {
    site_url: admin,
    uri_allow_list: (allow.includes(need) ? allow : [...allow, need]).join(","),
    disable_signup: true,
    external_anonymous_users_enabled: false,
    password_min_length: minLength,
    mailer_subjects_invite: subject("invite"),
    mailer_templates_invite_content: template("invite.html"),
    mailer_subjects_recovery: subject("recovery"),
    mailer_templates_recovery_content: template("recovery.html"),
  };
}

export async function provisionSupabase(o: SupabaseOptions): Promise<SupabaseResult> {
  const { tenant, env, log, dryRun, repoRoot } = o;
  for (const s of [env.accessToken, env.dbPassword, env.publishToken, env.deployHookUrl, env.serviceRoleKey])
    log.secret(s);

  const unknown = o.steps.filter((s) => !(ALL_STEPS as readonly string[]).includes(s));
  if (unknown.length) {
    log.error(`Bilinmeyen adım: ${unknown.join(", ")}. Geçerli: ${ALL_STEPS.join(", ")}`);
    return { exitCode: 2 };
  }
  const ref = tenant.supabase.projectRef;
  if (!/^[a-z]{20}$/.test(ref)) {
    log.error(
      `tenant.json › supabase.projectRef geçerli değil ("${ref}"): 20 küçük harf, Project Settings › General.`,
    );
    return { exitCode: 2 };
  }
  const projectUrl = tenant.supabase.url.replace(/\/+$/, "");
  if (projectUrl !== `https://${ref}.supabase.co`)
    log.warn(
      `tenant.json › supabase.url (${projectUrl}) proje ref'iyle uyuşmuyor; Storage ve Auth isteği bu adrese gider.`,
    );

  const mgmt = jsonApi(
    createClient({ baseUrl: MANAGEMENT_API, token: env.accessToken, log, fetch: o.fetch, readOnly: dryRun }),
    log,
    "Supabase",
  );
  const cliEnv = (withPassword: boolean): Record<string, string> => ({
    SUPABASE_ACCESS_TOKEN: env.accessToken,
    ...(withPassword && env.dbPassword ? { SUPABASE_DB_PASSWORD: env.dbPassword } : {}),
  });
  const runCli = async (args: string[], withPassword: boolean, failure: string) => {
    log.info(`$ supabase ${args.join(" ")}`);
    const code = await o.cli(args, cliEnv(withPassword), (line) => log.info(`  │ ${line}`));
    if (code !== 0) throw new StepError(1, `${failure} (çıkış kodu ${code}).`);
  };

  /** Management API çağrısı: 401/403'ü yapılacak işle birlikte anlaşılır hataya çevirir. */
  const api = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 401) throw new StepError(2, "SUPABASE_ACCESS_TOKEN geçersiz ya da süresi dolmuş.");
      if (e.status === 403 || e.status === 404)
        throw new StepError(
          2,
          `${label}: SUPABASE_ACCESS_TOKEN'ın bu proje için yetkisi yok (organizasyon üyeliği ya da rolü; bazı ayarlar Owner/Administrator ister). ${e.message}`,
        );
      throw new StepError(1, `${label}: ${e.message}`);
    }
  };

  let serviceKey: string | undefined = env.serviceRoleKey;
  let projectApi: JsonApi | undefined;
  const project = async (): Promise<JsonApi> => {
    if (projectApi) return projectApi;
    if (!serviceKey) {
      type ApiKey = { name?: string; type?: string | null; api_key?: string | null };
      const keys = await api("API anahtarları", () =>
        mgmt.get<ApiKey[]>(`/v1/projects/${ref}/api-keys?reveal=true`),
      );
      serviceKey =
        (
          keys.find((k) => k.name === "service_role" && k.api_key) ??
          keys.find((k) => k.type === "secret" && k.api_key)
        )?.api_key ?? undefined;
      if (!serviceKey) throw new StepError(2, "Servis anahtarı okunamadı (API anahtarları erişimi gerekli).");
      log.secret(serviceKey);
    }
    // Eski service_role anahtarı JWT'dir ve Bearer'da da gider; yeni sb_secret_ anahtarı yalnızca apikey'de.
    const jwt = serviceKey.startsWith("eyJ");
    projectApi = jsonApi(
      createClient({
        baseUrl: projectUrl,
        token: serviceKey,
        log,
        fetch: o.fetch,
        readOnly: dryRun,
        bearer: jwt,
        headers: { apikey: serviceKey },
      }),
      log,
      "Supabase projesi",
    );
    return projectApi;
  };

  let planned = 0;
  let pendingMigrations = 0;

  const steps: Record<SupabaseStep, () => Promise<void>> = {
    async migrations() {
      const local = localMigrations(repoRoot);
      const remote = await api("Migration geçmişi", () =>
        mgmt.get<{ version: string; name?: string }[]>(`/v1/projects/${ref}/database/migrations`),
      );
      const localSet = new Set(local.map((m) => m.version));
      const remoteSet = new Set(remote.map((m) => m.version));
      const remoteOnly = remote.filter((m) => !localSet.has(m.version));
      if (remoteOnly.length)
        throw new StepError(
          3,
          `Uzakta repoda olmayan migration var: ${remoteOnly.map((m) => `${m.version}${m.name ? `_${m.name}` : ""}`).join(", ")}. ` +
            "Uzak şemayı elle değiştirmeyin; `supabase migration list --remote` ile karşılaştırıp repoya uydurun. Hiçbir şey uygulanmadı.",
        );
      const pending = local.filter((m) => !remoteSet.has(m.version));
      pendingMigrations = pending.length;
      if (!pending.length) {
        log.info(`= Uzak veritabanı güncel (${local.length} migration).`);
        return;
      }
      planned += pending.length;
      log.info(`${pending.length} bekleyen migration:`);
      for (const m of pending) log.info(`  + ${m.version}_${m.name}`);
      if (dryRun) {
        if (!env.dbPassword) log.warn("Uygulamak için SUPABASE_DB_PASSWORD gerekecek.");
        return;
      }
      if (!env.dbPassword)
        throw new StepError(
          2,
          "Bekleyen migration'ları uygulamak için SUPABASE_DB_PASSWORD (veritabanı şifresi) gerekli.",
        );
      await runCli(["link", ref], true, "supabase link başarısız");
      await runCli(
        ["db", "push", "--remote", "--yes"],
        true,
        "db push başarısız; sonraki adımlar çalıştırılmadı",
      );
      const after = new Set(
        (
          await api("Migration geçmişi", () =>
            mgmt.get<{ version: string }[]>(`/v1/projects/${ref}/database/migrations`),
          )
        ).map((m) => m.version),
      );
      const missing = pending.filter((m) => !after.has(m.version));
      if (missing.length)
        throw new StepError(
          1,
          `db push sonrası uygulanmamış görünen migration: ${missing.map((m) => m.version).join(", ")}`,
        );
      log.info(`${pending.length} migration uygulandı.`);
    },

    async storage() {
      const expected = expectedBuckets(repoRoot);
      const buckets = await (await project()).get<{ id: string; public?: boolean }[]>("/storage/v1/bucket");
      const byId = new Map(buckets.map((b) => [b.id, b]));
      const missing = expected.filter((id) => !byId.has(id));
      const notPublic = expected.filter((id) => byId.get(id) && byId.get(id)!.public === false);
      if (missing.length && dryRun && pendingMigrations) {
        log.info(`= Bucket'lar bekleyen migration'larla oluşacak: ${missing.join(", ")}`);
        return;
      }
      if (missing.length || notPublic.length)
        throw new StepError(
          1,
          `Storage: ${missing.length ? `eksik bucket ${missing.join(", ")}` : ""}${missing.length && notPublic.length ? "; " : ""}${notPublic.length ? `herkese açık değil ${notPublic.join(", ")}` : ""}. Bucket'lar ve politikaları migration'la gelir (#8); migration geçmişini kontrol edin.`,
        );
      log.info(`= Bucket'lar: ${expected.join(", ")} (herkese açık; politikalar migration'da)`);
    },

    async auth() {
      const current = await api("Auth ayarları", () =>
        mgmt.get<Record<string, unknown>>(`/v1/projects/${ref}/config/auth`),
      );
      const desired = desiredAuth(tenant, repoRoot, current);
      const changes = Object.entries(desired).filter(([k, v]) => current[k] !== v);
      for (const [k, v] of changes) {
        const show = k.includes("_templates_")
          ? "içerik güncellenecek"
          : `${JSON.stringify(current[k])} → ${JSON.stringify(v)}`;
        log.info(`  ~ Auth ${k}: ${show}`);
      }
      if (!changes.length) log.info("= Auth ayarları güncel.");
      if (!current.smtp_host)
        log.warn(
          "Özel SMTP ayarlı değil: Supabase'in yerleşik e-postası yalnızca proje ekibine gönderir; davet ve şifre sıfırlama müşterinin yöneticilerine ulaşmaz (Authentication › Emails › SMTP Settings, elle).",
        );
      if (!changes.length) return;
      planned += changes.length;
      if (dryRun) return;
      await api("Auth ayarları", () =>
        mgmt.patch(`/v1/projects/${ref}/config/auth`, Object.fromEntries(changes)),
      );
      log.info(`Auth: ${changes.length} alan güncellendi.`);
    },

    async secrets() {
      const desired: [string, string][] = [
        ["ADMIN_URL", adminUrl(tenant)],
        ["TENANT_NAME", tenant.name],
        ["TENANT_SLUG", tenant.slug],
        ["DEFAULT_LOCALE", tenant.i18n.defaultLocale],
        ["LOCALES", tenant.i18n.locales.join(",")],
      ];
      if (env.publishToken) {
        if (!o.repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(o.repo))
          throw new StepError(
            2,
            "PUBLISH_GITHUB_REPO için GITHUB_REPOSITORY (owner/repo) ortam değişkeni ya da --repo=<owner/repo> gerekli.",
          );
        desired.push(["PUBLISH_GITHUB_REPO", o.repo], ["PUBLISH_GITHUB_TOKEN", env.publishToken]);
      } else if (!env.deployHookUrl) {
        log.warn('PUBLISH_GITHUB_TOKEN yok: landing "Yayınla" çalışmaz (docs/tenant-onboarding.md › 5).');
      }
      if (env.publishEvent) {
        if (!PUBLISH_EVENTS.includes(env.publishEvent))
          throw new StepError(
            2,
            `PUBLISH_GITHUB_EVENT geçersiz: ${env.publishEvent} (${PUBLISH_EVENTS.join(" | ")})`,
          );
        desired.push(["PUBLISH_GITHUB_EVENT", env.publishEvent]);
      }
      if (env.deployHookUrl) {
        if (!env.deployHookUrl.startsWith("https://"))
          throw new StepError(2, "LANDING_DEPLOY_HOOK_URL https olmalı.");
        desired.push(["LANDING_DEPLOY_HOOK_URL", env.deployHookUrl]);
      }

      // API değerleri değil SHA-256 özetlerini döner; karşılaştırma özetle.
      const remote = new Map(
        (
          await api("Function secret'ları", () =>
            mgmt.get<{ name: string; value: string }[]>(`/v1/projects/${ref}/secrets`),
          )
        ).map((s) => [s.name, s.value]),
      );
      const changed = desired.filter(([name, value]) => {
        const r = remote.get(name);
        return r === undefined || (r !== sha256(value) && r !== value);
      });
      for (const [name] of changed) log.info(`  ${remote.has(name) ? "~" : "+"} secret ${name}`);
      const same = desired.length - changed.length;
      if (same) log.info(`= ${same} secret aynı.`);
      if (!changed.length) return;
      planned += changed.length;
      if (dryRun) return;
      await api("Function secret'ları", () =>
        mgmt.post(
          `/v1/projects/${ref}/secrets`,
          changed.map(([name, value]) => ({ name, value })),
        ),
      );
      log.info(`${changed.length} secret yazıldı (değerler gösterilmez).`);
    },

    async functions() {
      const fns = localFunctions(repoRoot);
      for (const fn of fns) log.info(`  + deploy ${fn}`);
      planned += fns.length;
      if (dryRun) return;
      for (const fn of fns)
        await runCli(
          ["functions", "deploy", fn, `--remote=${ref}`, "--use-api"],
          false,
          `${fn} deploy edilemedi`,
        );
    },

    async admin() {
      const p = await project();
      const existing = await p.get<{ user_id: string }[]>(
        "/rest/v1/profiles?select=user_id&role=eq.catering_admin&limit=1",
      );
      if (existing.length) {
        log.info("= İlk yönetici: zaten var (catering_admin).");
        return;
      }
      if (!o.admin) {
        log.warn(
          'Catering yöneticisi yok. Davet için tekrar çalıştırın: --admin-email=<e-posta> --admin-name="Ad Soyad"',
        );
        return;
      }
      const email = o.admin.email.trim().toLowerCase();
      const name = o.admin.name.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 2)
        throw new StepError(2, "--admin-email geçerli bir e-posta, --admin-name en az 2 karakter olmalı.");
      log.info(`  + davet ${email} (catering_admin)`);
      planned++;
      if (dryRun) return;

      const redirect = encodeURIComponent(`${adminUrl(tenant)}/auth/set-password`);
      const res = await p.raw("POST", `/auth/v1/invite?redirect_to=${redirect}`, {
        email,
        data: { full_name: name, tenant_name: tenant.name, locale: tenant.i18n.defaultLocale },
      });
      let userId: string | undefined;
      let created = false;
      if (res.status >= 200 && res.status < 300) {
        userId = (res.body as { id?: string })?.id;
        created = true;
      } else if (res.status === 422) {
        // Önceki bir çalıştırmada davet gitmiş ama profil yazılamamış: kullanıcıyı bul, profili tamamla.
        const list = await p.get<{ users?: { id: string; email?: string }[] }>(
          "/auth/v1/admin/users?page=1&per_page=1000",
        );
        userId = list.users?.find((u) => u.email?.toLowerCase() === email)?.id;
        log.info("  Kullanıcı zaten var; profil tamamlanıyor.");
      } else {
        throw new StepError(1, `Davet gönderilemedi: ${res.status} ${describeBody(log, res.body)}`);
      }
      if (!userId) throw new StepError(1, "Davet edilen kullanıcının kimliği alınamadı.");
      try {
        await p.post("/rest/v1/profiles", { user_id: userId, role: "catering_admin", full_name: name });
      } catch (e) {
        if (created) await p.del(`/auth/v1/admin/users/${userId}`).catch(() => undefined);
        throw new StepError(
          1,
          `Profil yazılamadı${created ? ", davet geri alındı" : ""}: ${(e as Error).message}`,
        );
      }
      log.info(`Davet gönderildi: ${email} (catering_admin, ${tenant.name}).`);
    },
  };

  log.info(`Supabase provizyonu: ${tenant.slug} (proje ${ref})${dryRun ? " — dry run" : ""}`);
  try {
    const info = await api("Proje bilgisi", () =>
      mgmt.get<{ status?: string; region?: string }>(`/v1/projects/${ref}`),
    );
    if (info.status === "INACTIVE" || info.status === "PAUSING")
      throw new StepError(2, "Proje duraklatılmış: Dashboard › Restore project, sonra tekrar çalıştırın.");
    if (info.status && info.status !== "ACTIVE_HEALTHY") log.warn(`Proje durumu: ${info.status}`);

    for (const step of ALL_STEPS) {
      if (!o.steps.includes(step)) continue;
      log.info(`— ${step}`);
      await steps[step]();
    }
  } catch (e) {
    if (e instanceof StepError) {
      log.error(log.redact(e.message));
      return { exitCode: e.exitCode };
    }
    log.error(log.redact((e as Error).message));
    return { exitCode: 1 };
  }

  if (dryRun) log.info(`Dry run: hiçbir değişiklik yapılmadı (${planned} değişiklik planlandı).`);
  else log.info("Tamam.");
  return { exitCode: 0 };
}
