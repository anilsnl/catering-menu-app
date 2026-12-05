// #30 Cloudflare provizyonu: Pages projeleri (direct upload), custom domain'ler, DNS, güvenlik ayarları ve
// www → kök yönlendirmesi. Akış: ön kontrol (token, yetkiler, zone) → mevcut durumu oku → plan →
// çakışma varsa hiçbir şey yapmadan dur → dry-run'da planı yaz → uygula.
//
// Idempotent: her kaynak önce okunur; yalnızca eksik ya da farklı olan yazılır. İkinci çalıştırma
// yalnızca GET isteği atar. Müşterinin mevcut DNS kayıtları ve yönlendirme kuralları değiştirilmez.
//
// Deploy hook yok: Direct Upload projelerinde Cloudflare deploy hook'u oluşturulamıyor. Landing'in
// "Yayınla" yolu GitHub workflow_dispatch → deploy-tenant, targets=landing (open-questions 15, #95, publish-landing/trigger.ts).

import { ApiError, cloudflareApi, createClient, type CloudflareApi, type FetchLike } from "./http.ts";
import type { Logger } from "./log.ts";
import { projectName, siteHosts, SITES, type Site, type TenantConfig } from "./tenant.ts";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

/** Token yetkileri, Cloudflare panelindeki adlarıyla (My Profile › API Tokens › Create Custom Token). */
export const PERMISSIONS = {
  pages: "Account › Cloudflare Pages › Edit",
  zone: "Zone › Zone › Read",
  dns: "Zone › DNS › Edit",
  settings: "Zone › Zone Settings › Edit",
  redirect: "Zone › Single Redirect › Edit",
} as const;
type Perm = keyof typeof PERMISSIONS;

export const REDIRECT_PHASE = "http_request_dynamic_redirect";
export const REDIRECT_REF = "cma_www_to_apex";
/** Cloudflare'in "www'yi köke yönlendir" rehberindeki kaynak sunucusuz, proxied kayıt (TEST-NET adresi). */
export const WWW_PLACEHOLDER_IP = "192.0.2.1";
const HSTS_MAX_AGE = 31536000;
const MIN_TLS = "1.2";

export type StepAction = "create" | "update" | "ok";
export type Step = {
  resource: string;
  action: StepAction;
  detail?: string;
  perm: Perm;
  run?: () => Promise<void>;
};

export type CloudflareResult = {
  /** 0 tamam, 1 API/beklenmeyen hata, 2 yetki ya da yapılandırma eksik, 3 çakışma. */
  exitCode: 0 | 1 | 2 | 3;
  steps: Step[];
  conflicts: string[];
  missing: string[];
};

export type CloudflareOptions = {
  tenant: TenantConfig;
  token: string;
  dryRun: boolean;
  log: Logger;
  fetch?: FetchLike;
};

type Zone = { id: string; name: string; status?: string; account?: { id?: string } };
type PagesProject = { name: string; subdomain?: string };
type PagesDomain = { name: string; status?: string };
type DnsRecord = { id: string; type: string; name: string; content: string; proxied?: boolean };
type Setting<T> = { id: string; value: T };
type Hsts = {
  enabled?: boolean;
  max_age?: number;
  include_subdomains?: boolean;
  preload?: boolean;
  nosniff?: boolean;
};
type Rule = {
  id?: string;
  ref?: string;
  description?: string;
  expression: string;
  action: string;
  action_parameters?: unknown;
  enabled?: boolean;
};
type Ruleset = { id: string; rules?: Rule[] };

const SYMBOL: Record<StepAction, string> = { create: "+", update: "~", ok: "=" };
const norm = (s: string) => s.trim().toLowerCase().replace(/\.$/, "");

export async function provisionCloudflare(opts: CloudflareOptions): Promise<CloudflareResult> {
  const { tenant, token, dryRun, log } = opts;
  const steps: Step[] = [];
  const conflicts: string[] = [];
  const result = (exitCode: CloudflareResult["exitCode"], missing: string[] = []): CloudflareResult => ({
    exitCode,
    steps,
    conflicts,
    missing,
  });

  // --- Yapılandırma (API'ye gitmeden) -------------------------------------
  log.secret(token);
  const accountId = tenant.cloudflare.accountId;
  if (!/^[0-9a-f]{32}$/.test(accountId)) {
    log.error(
      `tenant.json › cloudflare.accountId geçerli değil ("${accountId}"). Cloudflare panelinde alan adının sağ alt köşesindeki Account ID (32 karakter) yazılmalı.`,
    );
    return result(2);
  }
  const root = tenant.domains.root;
  const zoneName = tenant.cloudflare.zoneName ?? root;
  if (norm(root) !== norm(zoneName) && !norm(root).endsWith(`.${norm(zoneName)}`)) {
    log.error(`domains.root (${root}) cloudflare.zoneName (${zoneName}) altında değil.`);
    return result(2);
  }

  const cf = cloudflareApi(
    createClient({ baseUrl: CLOUDFLARE_API, token, log, fetch: opts.fetch, readOnly: dryRun }),
    log,
  );
  const hosts = siteHosts(tenant);
  log.info(`Cloudflare provizyonu: ${tenant.slug} (zone ${zoneName})${dryRun ? " — dry run" : ""}`);

  // --- Ön kontrol: token ve yetkiler ---------------------------------------
  if (!(await verifyToken(cf, accountId))) {
    log.error("CLOUDFLARE_API_TOKEN geçersiz, süresi dolmuş ya da devre dışı.");
    return result(2);
  }

  const missing = new Set<Perm>();
  const probe = async <T>(perm: Perm, fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError && e.forbidden) {
        missing.add(perm);
        return undefined;
      }
      throw e;
    }
  };

  await probe("pages", () => cf.get<PagesProject[]>(`/accounts/${accountId}/pages/projects`));
  const zones = await probe("zone", () => cf.get<Zone[]>(`/zones?name=${encodeURIComponent(zoneName)}`));
  const zone = zones?.find((z) => norm(z.name) === norm(zoneName));
  if (!zone) {
    missing.add("zone");
    log.error(
      `${zoneName} bu token'la görünmüyor: alan adı bu Cloudflare hesabına eklenmemiş olabilir (nameserver adımı) ya da token'da bu alan adı için Zone Read yetkisi yok.`,
    );
  } else if (zone.account?.id && zone.account.id !== accountId) {
    log.error(
      `${zoneName} başka bir Cloudflare hesabında (${zone.account.id}). Pages projeleri ve alan adı aynı hesapta olmalı; tenant.json › cloudflare.accountId'yi kontrol edin.`,
    );
    return result(2);
  }

  const z = zone ? `/zones/${zone.id}` : "";
  let alwaysHttps: Setting<string> | undefined;
  let redirectRuleset: Ruleset | undefined;
  if (zone) {
    await probe("dns", () => cf.get<DnsRecord[]>(`${z}/dns_records?per_page=1`));
    alwaysHttps = await probe("settings", () => cf.get<Setting<string>>(`${z}/settings/always_use_https`));
    if (hosts.www)
      redirectRuleset = await probe("redirect", () =>
        cf.find<Ruleset>(`${z}/rulesets/phases/${REDIRECT_PHASE}/entrypoint`),
      );
  }
  if (missing.size) {
    const names = [...missing].map((p) => PERMISSIONS[p]);
    log.error("Cloudflare token'ında eksik yetki:");
    for (const n of names) log.error(`  - ${n}`);
    log.info(
      "Token'ı düzenleyin (My Profile › API Tokens) ve tekrar çalıştırın. Hiçbir değişiklik yapılmadı.",
    );
    return result(2, names);
  }
  if (zone!.status && zone!.status !== "active")
    log.warn(
      `Zone durumu "${zone!.status}": nameserver değişikliği henüz görülmedi. Kurulum yapılır ama SSL, zone aktif olunca gelir.`,
    );

  // --- Mevcut durum ve plan -------------------------------------------------
  const subdomain: Partial<Record<Site, string>> = {};
  const existing = new Set<Site>();

  for (const site of SITES) {
    const name = projectName(tenant.slug, site);
    const project = await cf.find<PagesProject>(`/accounts/${accountId}/pages/projects/${name}`);
    if (project) {
      existing.add(site);
      subdomain[site] = project.subdomain ?? `${name}.pages.dev`;
      steps.push({ resource: `Pages projesi ${name}`, action: "ok", detail: subdomain[site], perm: "pages" });
    } else {
      steps.push({
        resource: `Pages projesi ${name}`,
        action: "create",
        detail: "direct upload, production branch main",
        perm: "pages",
        run: async () => {
          const p = await cf.post<PagesProject>(`/accounts/${accountId}/pages/projects`, {
            name,
            production_branch: "main",
          });
          subdomain[site] = p?.subdomain ?? `${name}.pages.dev`;
        },
      });
    }
  }

  for (const site of SITES) {
    const name = projectName(tenant.slug, site);
    const host = hosts[site];
    const domains = existing.has(site)
      ? await cf.get<PagesDomain[]>(`/accounts/${accountId}/pages/projects/${name}/domains`)
      : [];
    const found = domains.find((d) => norm(d.name) === norm(host));
    steps.push(
      found
        ? { resource: `Alan adı ${host} → ${name}`, action: "ok", detail: found.status, perm: "pages" }
        : {
            resource: `Alan adı ${host} → ${name}`,
            action: "create",
            perm: "pages",
            run: async () => {
              await cf.post(`/accounts/${accountId}/pages/projects/${name}/domains`, { name: host });
            },
          },
    );
  }

  const planRecord = async (host: string, type: "CNAME" | "A", target: () => string, known: boolean) => {
    const records = await cf.get<DnsRecord[]>(`${z}/dns_records?name=${encodeURIComponent(host)}`);
    const resource = `DNS ${host}`;
    const describe = (rs: DnsRecord[]) =>
      rs.map((r) => `${r.type} ${r.content}${r.proxied ? " (proxied)" : ""}`).join(", ");
    const create = async () => {
      // Pages alan adını eklerken kaydı kendisi oluşturmuş olabilir: önce yeniden bak.
      const now = await cf.get<DnsRecord[]>(`${z}/dns_records?name=${encodeURIComponent(host)}`);
      const same = now.find((r) => r.type === type && norm(r.content) === norm(target()));
      if (same) {
        if (!same.proxied) await cf.patch(`${z}/dns_records/${same.id}`, { proxied: true });
        return;
      }
      if (now.length) throw new Error(`${host} için bu arada başka kayıt oluşmuş: ${describe(now)}`);
      await cf.post(`${z}/dns_records`, {
        type,
        name: host,
        content: target(),
        proxied: true,
        ttl: 1,
        comment: `${tenant.slug}: catering-menu-app provizyonu`,
      });
    };

    if (records.length === 0) {
      steps.push({
        resource,
        action: "create",
        detail: `${type} ${target()} (proxied)`,
        perm: "dns",
        run: create,
      });
      return;
    }
    if (!known) {
      conflicts.push(
        `${host}: mevcut kayıt ${describe(records)}; Pages projesi henüz yok, kaydın sahibi belirsiz`,
      );
      return;
    }
    const [only] = records;
    if (records.length === 1 && only && only.type === type && norm(only.content) === norm(target())) {
      steps.push(
        only.proxied
          ? { resource, action: "ok", detail: `${type} ${only.content} (proxied)`, perm: "dns" }
          : {
              resource,
              action: "update",
              detail: "proxied: false → true",
              perm: "dns",
              run: async () => {
                await cf.patch(`${z}/dns_records/${only.id}`, { proxied: true });
              },
            },
      );
      return;
    }
    conflicts.push(`${host}: mevcut kayıt ${describe(records)} (beklenen ${type} ${target()}, proxied)`);
  };

  for (const site of SITES) {
    const fallback = `${projectName(tenant.slug, site)}.pages.dev`;
    await planRecord(hosts[site], "CNAME", () => subdomain[site] ?? fallback, existing.has(site));
  }
  if (hosts.www) await planRecord(hosts.www, "A", () => WWW_PLACEHOLDER_IP, true);

  // Güvenlik ayarları: yalnızca daha zayıfsa yükseltilir.
  if (alwaysHttps?.value !== "on")
    steps.push(
      settingStep(cf, z, "always_use_https", "Always Use HTTPS", "on", `${alwaysHttps?.value} → on`),
    );
  else steps.push({ resource: "Always Use HTTPS", action: "ok", detail: "on", perm: "settings" });

  const tls = await cf.get<Setting<string>>(`${z}/settings/min_tls_version`);
  if (Number(tls.value) < Number(MIN_TLS))
    steps.push(settingStep(cf, z, "min_tls_version", "Minimum TLS", MIN_TLS, `${tls.value} → ${MIN_TLS}`));
  else steps.push({ resource: "Minimum TLS", action: "ok", detail: tls.value, perm: "settings" });

  const security = await cf.get<Setting<{ strict_transport_security?: Hsts }>>(
    `${z}/settings/security_header`,
  );
  const hsts = security.value?.strict_transport_security ?? {};
  if (hsts.enabled && (hsts.max_age ?? 0) >= HSTS_MAX_AGE) {
    steps.push({ resource: "HSTS", action: "ok", detail: `max-age=${hsts.max_age}`, perm: "settings" });
  } else {
    // includeSubDomains varsayılan kapalı: zone'daki müşteriye ait (HTTPS'siz olabilecek) alt alan adlarını
    // kilitlemesin. Bizim host'larımızın her biri zaten HSTS alır; Pages `_headers` da gönderir.
    const value = {
      strict_transport_security: {
        enabled: true,
        max_age: Math.max(hsts.max_age ?? 0, HSTS_MAX_AGE),
        include_subdomains: hsts.include_subdomains ?? false,
        preload: hsts.preload ?? false,
        nosniff: hsts.nosniff ?? true,
      },
    };
    const was = hsts.enabled ? `max-age=${hsts.max_age}` : "kapalı";
    steps.push(
      settingStep(
        cf,
        z,
        "security_header",
        "HSTS",
        value,
        `${was} → max-age=${value.strict_transport_security.max_age}`,
      ),
    );
  }

  if (hosts.www) steps.push(redirectStep(cf, z, hosts.www, root, tenant.slug, redirectRuleset));

  // --- Çakışma, plan, uygulama ----------------------------------------------
  if (conflicts.length) {
    log.error("DNS çakışması: mevcut kayıtlar değiştirilmez.");
    for (const c of conflicts) log.error(`  - ${c}`);
    log.info(
      "Kaydı Cloudflare › DNS'ten kaldırın ya da tenant.json'daki alt alan adı önekini değiştirin, sonra tekrar çalıştırın. Hiçbir değişiklik yapılmadı.",
    );
    return result(3);
  }

  log.info("Plan:");
  for (const s of steps) log.info(`  ${SYMBOL[s.action]} ${s.resource}${s.detail ? ` — ${s.detail}` : ""}`);
  const pending = steps.filter((s) => s.run);
  if (!pending.length) {
    log.info("Değişiklik yok.");
  } else if (dryRun) {
    log.info(`Dry run: hiçbir değişiklik yapılmadı (${pending.length} değişiklik planlandı).`);
    return result(0);
  } else {
    let done = 0;
    for (const s of pending) {
      try {
        await s.run!();
        done++;
        log.info(`  ${SYMBOL[s.action]} ${s.resource}: tamam`);
      } catch (e) {
        const message = log.redact((e as Error).message);
        if (e instanceof ApiError && e.forbidden) {
          log.error(
            `${s.resource}: token'ın yazma yetkisi yok → ${PERMISSIONS[s.perm]} gerekli. (${message})`,
          );
          return result(2, [PERMISSIONS[s.perm]]);
        }
        log.error(`${s.resource}: ${message}`);
        log.info(
          `${done}/${pending.length} değişiklik uygulandı. Script tekrar çalıştırılabilir (idempotent).`,
        );
        return result(1);
      }
    }
    log.info(`${done} değişiklik uygulandı.`);
  }

  if (!dryRun) await reportDomains(cf, log, accountId, tenant.slug, hosts);
  log.info(
    `Adresler: https://${hosts.landing}${hosts.www ? ` (www → kök)` : ""}, https://${hosts.admin}, https://${hosts.menu}`,
  );
  log.info(
    'Landing "Yayınla": Direct Upload projesinde deploy hook yok; yol GitHub workflow_dispatch → deploy-tenant (yalnızca landing).',
  );
  return result(0);
}

async function verifyToken(cf: CloudflareApi, accountId: string): Promise<boolean> {
  // Kullanıcı token'ı ve hesap token'ı farklı uç noktalarda doğrulanır.
  for (const path of ["/user/tokens/verify", `/accounts/${accountId}/tokens/verify`]) {
    try {
      const r = await cf.get<{ status?: string }>(path);
      if (r?.status === "active") return true;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    }
  }
  return false;
}

function settingStep(
  cf: CloudflareApi,
  z: string,
  id: string,
  label: string,
  value: unknown,
  detail: string,
): Step {
  return {
    resource: label,
    action: "update",
    detail,
    perm: "settings",
    run: async () => {
      await cf.patch(`${z}/settings/${id}`, { value });
    },
  };
}

function redirectRule(www: string, root: string, slug: string): Rule {
  return {
    ref: REDIRECT_REF,
    description: `${slug}: www → kök (catering-menu-app)`,
    expression: `(http.host eq "${www}")`,
    action: "redirect",
    action_parameters: {
      from_value: {
        status_code: 301,
        target_url: { expression: `concat("https://${root}", http.request.uri.path)` },
        preserve_query_string: true,
      },
    },
    enabled: true,
  };
}

const sameRule = (a: Rule, b: Rule) =>
  a.expression === b.expression &&
  a.action === b.action &&
  (a.enabled ?? true) === (b.enabled ?? true) &&
  JSON.stringify(a.action_parameters) === JSON.stringify(b.action_parameters);

function redirectStep(
  cf: CloudflareApi,
  z: string,
  www: string,
  root: string,
  slug: string,
  ruleset: Ruleset | undefined,
): Step {
  const desired = redirectRule(www, root, slug);
  const resource = `Yönlendirme ${www} → https://${root} (301)`;
  if (!ruleset)
    return {
      resource,
      action: "create",
      perm: "redirect",
      run: async () => {
        await cf.post(`${z}/rulesets`, {
          name: "default",
          kind: "zone",
          phase: REDIRECT_PHASE,
          rules: [desired],
        });
      },
    };
  const current = ruleset.rules?.find((r) => r.ref === REDIRECT_REF);
  if (!current)
    return {
      resource,
      action: "create",
      perm: "redirect",
      // Var olan kurallar korunur: tek kural eklenir (ruleset'in tamamı PUT ile değiştirilmez).
      run: async () => {
        await cf.post(`${z}/rulesets/${ruleset.id}/rules`, desired);
      },
    };
  if (sameRule(current, desired)) return { resource, action: "ok", perm: "redirect" };
  return {
    resource,
    action: "update",
    perm: "redirect",
    run: async () => {
      await cf.patch(`${z}/rulesets/${ruleset.id}/rules/${current.id}`, desired);
    },
  };
}

async function reportDomains(
  cf: CloudflareApi,
  log: Logger,
  accountId: string,
  slug: string,
  hosts: ReturnType<typeof siteHosts>,
) {
  const waiting: string[] = [];
  for (const site of SITES) {
    const name = projectName(slug, site);
    const domains =
      (await cf.find<PagesDomain[]>(`/accounts/${accountId}/pages/projects/${name}/domains`)) ?? [];
    const d = domains.find((x) => norm(x.name) === norm(hosts[site]));
    if (d?.status !== "active") waiting.push(`${hosts[site]} (${d?.status ?? "yok"})`);
  }
  if (waiting.length)
    log.info(
      `SSL bekleniyor: ${waiting.join(", ")}. Genellikle 15 dk içinde "active" olur; durum: Workers & Pages › <proje> › Custom domains.`,
    );
  else log.info("Üç alan adı da aktif (SSL hazır).");
}
