import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { findRepoRoot, loadTenant, resolveTenantSlug } from "@cma/config";
import { tenantIntegration } from "@cma/config/astro";
import { defineConfig } from "astro/config";
import { inlineParts, landingHeaders } from "./src/lib/headers.ts";

/** All HTML files in the build output. */
function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
  );
}

/**
 * Cloudflare Pages `_headers` (#29). The CSP style hashes are computed from the actual `<style>`
 * contents in the output; an inline script fails the build (CSP `script-src 'self'`).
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
          if (parts.scripts) throw new Error(`[landing] inline script would be blocked by the CSP: ${file}`);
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
        logger.info(`_headers written (${new Set(styles).size} inline style hashes)`);
      },
    },
  };
}

// TENANT=<slug> is required (dev and build). i18n.defaultLocale and i18n.locales come from tenant.json.
export default defineConfig({
  output: "static",
  build: { inlineStylesheets: "never" },
  // Scripts are separate files (CSP: no inline scripts)
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [tenantIntegration(), landingHeadersIntegration()],
});
