// Provizyon script'lerinin tenant bilgisi: `tenants/<slug>/tenant.json` (@cma/config ile doğrulanır)
// ve ondan türeyen host'lar, Pages proje adları, URL'ler. Tenant'a özel hiçbir değer burada sabit değildir.

import { findRepoRoot, loadTenant, resolveTenantSlug } from "../../../packages/config/src/index.ts";
import type { TenantConfig } from "../../../packages/config/src/index.ts";

export type { TenantConfig };
export { findRepoRoot, loadTenant };

export const SITES = ["landing", "admin", "menu"] as const;
export type Site = (typeof SITES)[number];

/** Cloudflare Pages proje adı: `<slug>-landing`, `<slug>-admin`, `<slug>-menu`. */
export const projectName = (slug: string, site: Site) => `${slug}-${site}`;

export type Hosts = { landing: string; admin: string; menu: string; www?: string };

export function siteHosts(t: TenantConfig): Hosts {
  const root = t.domains.root;
  return {
    landing: root,
    admin: `${t.domains.adminSubdomain}.${root}`,
    menu: `${t.domains.menuSubdomain}.${root}`,
    ...(t.domains.www ? { www: `www.${root}` } : {}),
  };
}

export const adminUrl = (t: TenantConfig) => `https://${siteHosts(t).admin}`;

/** Argüman ya da `TENANT` ortam değişkeninden tenant'ı yükler. */
export function tenantFromArgs(
  positional: string | undefined,
  env: Record<string, string | undefined>,
  cwd: string,
): { tenant: TenantConfig; repoRoot: string } {
  const repoRoot = findRepoRoot(cwd);
  const slug = resolveTenantSlug({ TENANT: positional ?? env.TENANT }, repoRoot);
  return { tenant: loadTenant(slug, repoRoot), repoRoot };
}

/** Komut satırı: `--flag`, `--key=value` ve konumsal argümanlar. */
export function parseArgs(argv: string[]): { flags: Map<string, string | true>; positional: string[] } {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith("--")) {
      positional.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    if (eq > 0) flags.set(a.slice(2, eq), a.slice(eq + 1));
    else flags.set(a.slice(2), true);
  }
  return { flags, positional };
}

/** Secret'lar komut satırından alınmaz: süreç listesinde ve kabuk geçmişinde görünür. */
export const SECRET_FLAGS = ["token", "api-token", "password", "db-password", "service-role-key", "key"];

export function rejectSecretFlags(flags: Map<string, string | true>): string | undefined {
  const bad = SECRET_FLAGS.filter((f) => flags.has(f));
  if (!bad.length) return undefined;
  return `Secret'lar argüman olarak verilmez (${bad.map((f) => `--${f}`).join(", ")}); ortam değişkeni kullanın.`;
}
