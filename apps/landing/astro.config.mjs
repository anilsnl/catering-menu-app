import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { findRepoRoot, loadTenant, resolveTenantSlug } from "@cma/config";
import { tenantIntegration } from "@cma/config/astro";
import { defineConfig } from "astro/config";
import { inlineParts, landingHeaders } from "./src/lib/headers.ts";

/** Çıktıdaki bütün HTML dosyaları. */
function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
  );
}

/**
 * Cloudflare Pages `_headers` (#29). CSP'deki stil özetleri çıktıdaki gerçek `<style>` içeriklerinden
 * hesaplanır; satır içi betik varsa build durur (CSP `script-src 'self'`).
 */
function landingHeadersIntegration() {
  let root = "";
  let locales = { defaultLocale: "tr", locales: ["tr"] };
  return {
    name: "cma:landing-headers",
    hooks: {
      "astro:config:done": ({ config }) => {
        root = fileURLToPath(config.root);
        locales = { defaultLocale: config.i18n?.defaultLocale ?? "tr", locales: config.i18n?.locales ?? [] };
      },
      "astro:build:done": async ({ dir, logger }) => {
        const repoRoot = findRepoRoot(root);
        const tenant = loadTenant(resolveTenantSlug(process.env, repoRoot), repoRoot);
        const out = fileURLToPath(dir);
        const styles = [];
        for (const file of htmlFiles(out)) {
          const parts = inlineParts(readFileSync(file, "utf8"));
          if (parts.scripts) throw new Error(`[landing] satır içi betik CSP'ye takılır: ${file}`);
          styles.push(...parts.styles);
        }
        writeFileSync(
          join(out, "_headers"),
          landingHeaders({
            supabaseUrl: tenant.supabase.url,
            inlineStyles: styles,
            otherLocales: locales.locales.filter((l) => l !== locales.defaultLocale),
          }),
        );
        logger.info(`_headers yazıldı (${new Set(styles).size} satır içi stil özeti)`);
      },
    },
  };
}

// TENANT=<slug> zorunlu (dev ve build). i18n.defaultLocale ve i18n.locales tenant.json'dan gelir.
export default defineConfig({
  output: "static",
  build: { inlineStylesheets: "never" },
  // Betikler ayrı dosya (CSP: satır içi betik yok)
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [tenantIntegration(), landingHeadersIntegration()],
});
