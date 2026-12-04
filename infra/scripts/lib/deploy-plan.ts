// #32 deploy-tenant workflow'unun ilk işi: girdileri doğrular ve hangi işlerin çalışacağını belirler.
// Workflow girdileri ve repository_dispatch payload'ı burada doğrulanmadan hiçbir yerde kullanılmaz
// (environment adı dahil). Saf mantık; CLI: infra/scripts/deploy-plan.ts.

import { siteHosts, SITES, type Site, type TenantConfig } from "./tenant.ts";

export const TARGETS = ["db", "functions", ...SITES] as const;
export type Target = (typeof TARGETS)[number];
/** "Yayınla" (publish-landing fonksiyonu) bu olayı gönderir. */
export const PUBLISH_EVENT = "publish-landing";

export type PlanInput = {
  event: string;
  /** github.ref */
  ref: string;
  /** repository_dispatch: github.event.action (= event_type) */
  action?: string;
  tenant?: string;
  targets?: string;
  dryRun?: string;
  payloadTenant?: string;
};

export type PlanSource = { tenants: string[]; load: (slug: string) => TenantConfig };

export type Plan = {
  tenant: string;
  targets: Target[];
  sites: Site[];
  dryRun: boolean;
  config: TenantConfig;
};

export class PlanError extends Error {}

const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;

export function resolvePlan(input: PlanInput, source: PlanSource): Plan {
  let slug: string;
  let targets: Target[];
  let dryRun: boolean;

  if (input.event === "repository_dispatch") {
    if (input.action !== PUBLISH_EVENT)
      throw new PlanError(
        `repository_dispatch olayı "${input.action ?? ""}" desteklenmiyor; yalnızca ${PUBLISH_EVENT}.`,
      );
    slug = (input.payloadTenant ?? "").trim();
    targets = ["landing"];
    dryRun = false;
  } else if (input.event === "workflow_dispatch") {
    slug = (input.tenant ?? "").trim();
    targets = parseTargets(input.targets ?? "");
    dryRun = input.dryRun === "true";
  } else {
    throw new PlanError(
      `Bu workflow ${input.event} ile çalışmaz (workflow_dispatch ya da repository_dispatch).`,
    );
  }

  if (!SLUG.test(slug)) throw new PlanError(`Tenant adı geçersiz: "${slug}"`);
  if (!source.tenants.includes(slug))
    throw new PlanError(
      `Tenant "${slug}" yok (tenants/${slug}/tenant.json). Mevcut: ${source.tenants.join(", ")}`,
    );
  if (input.ref !== "refs/heads/main" && !dryRun)
    throw new PlanError(
      `Deploy yalnızca main dalından yapılır (${input.ref}); başka dalda yalnızca dry run.`,
    );

  // tenant.json şema doğrulaması burada (loadTenant); hatalı alanı söyleyerek durur.
  const config = source.load(slug);
  if (!config.features.landing && targets.includes("landing")) {
    if (targets.length === 1)
      throw new PlanError(`${slug} için features.landing kapalı; landing deploy edilmez.`);
    targets = targets.filter((t) => t !== "landing");
  }
  const sites = SITES.filter((s) => targets.includes(s));
  if (sites.length && !/^[0-9a-f]{32}$/.test(config.cloudflare.accountId))
    throw new PlanError(
      `tenant.json › cloudflare.accountId geçerli değil ("${config.cloudflare.accountId}"); site deploy'u için Cloudflare Account ID gerekli.`,
    );
  return { tenant: slug, targets, sites, dryRun, config };
}

function parseTargets(raw: string): Target[] {
  const words = raw
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (!words.length) throw new PlanError(`en az bir hedef gerekli: ${TARGETS.join(", ")}`);
  const unknown = words.filter((w) => !(TARGETS as readonly string[]).includes(w));
  if (unknown.length)
    throw new PlanError(`Bilinmeyen hedef: ${unknown.join(", ")}. Geçerli: ${TARGETS.join(", ")}`);
  return TARGETS.filter((t) => words.includes(t));
}

/** `$GITHUB_OUTPUT` satırları. Hiçbiri secret değil (hesap ID'si ve adresler tenant.json'da açık). */
export function planOutputs(plan: Plan, config: TenantConfig = plan.config): Record<string, string> {
  const hosts = siteHosts(config);
  const flag = (t: Target) => String(plan.targets.includes(t));
  return {
    tenant: plan.tenant,
    dry_run: String(plan.dryRun),
    targets: plan.targets.join(","),
    db: flag("db"),
    functions: flag("functions"),
    landing: flag("landing"),
    admin: flag("admin"),
    menu: flag("menu"),
    sites: JSON.stringify(plan.sites),
    account_id: config.cloudflare.accountId,
    landing_url: `https://${hosts.landing}`,
    admin_url: `https://${hosts.admin}`,
    menu_url: `https://${hosts.menu}`,
  };
}
