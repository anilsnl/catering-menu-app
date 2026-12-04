import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import {
  BRAND_BASE,
  brandFiles,
  findRepoRoot,
  loadTenant,
  missingBrandFiles,
  resolveTenantSlug,
  type TenantConfig,
} from "./index.ts";
import { scanDirForSecrets } from "./secrets.ts";
import { tenantPlugin } from "./vite.ts";

export type TenantIntegrationOptions = {
  env?: Record<string, string | undefined>;
  repoRoot?: string;
};

/**
 * Landing için Vite eklentisinin Astro karşılığı: aynı `loadTenant`.
 * - `i18n.defaultLocale` ve `i18n.locales` tenant'tan gelir (varsayılan dil kökte).
 * - `virtual:tenant` modülü ve dev'de `/tenant/...` marka dosyaları.
 * - Build sonunda marka dosyalarını `dist/tenant/` altına kopyalar ve çıktıda secret arar.
 * `astro check` (sync) tenant gerektirmez; yalnızca dev ve build'de `TENANT` zorunludur.
 */
export function tenantIntegration(options: TenantIntegrationOptions = {}): AstroIntegration {
  let tenant: TenantConfig | undefined;
  let repoRoot = options.repoRoot ?? "";

  return {
    name: "cma:tenant",
    hooks: {
      "astro:config:setup": ({ command, config, updateConfig }) => {
        if (command !== "dev" && command !== "build") return;
        const env = options.env ?? process.env;
        repoRoot ||= findRepoRoot(fileURLToPath(config.root));
        tenant = loadTenant(resolveTenantSlug(env, repoRoot), repoRoot);
        updateConfig({
          // canonical ve hreflang adresleri için
          site: config.site ?? `https://${tenant.domains.root}`,
          i18n: {
            defaultLocale: tenant.i18n.defaultLocale,
            locales: [...tenant.i18n.locales],
            routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false, fallbackType: "redirect" },
          },
          vite: { plugins: [tenantPlugin({ env, repoRoot, spa: false })] },
        });
      },

      "astro:build:done": ({ dir, logger }) => {
        if (!tenant) return;
        const out = fileURLToPath(dir);
        const missing = new Set(missingBrandFiles(tenant, repoRoot));
        for (const rel of brandFiles(tenant)) {
          if (missing.has(`tenants/${tenant.slug}/${rel}`)) continue;
          const target = join(out, BRAND_BASE, rel);
          mkdirSync(dirname(target), { recursive: true });
          copyFileSync(join(repoRoot, "tenants", tenant.slug, rel), target);
        }
        const secrets = existsSync(out) ? scanDirForSecrets(out) : [];
        if (secrets.length) {
          logger.error(secrets.join("\n"));
          throw new Error("[tenant] build çıktısında secret izi bulundu");
        }
      },
    },
  };
}
