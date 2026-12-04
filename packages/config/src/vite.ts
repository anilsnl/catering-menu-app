import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { HtmlTagDescriptor, Plugin } from "vite";
import {
  BRAND_BASE,
  accentCss,
  brandFiles,
  findRepoRoot,
  loadTenant,
  missingBrandFiles,
  resolveTenantSlug,
  toPublicTenant,
  type PublicTenant,
  type TenantConfig,
} from "./index.ts";
import { headersFile, redirectsFile } from "./headers.ts";
import { findSecrets } from "./secrets.ts";

export const VIRTUAL_ID = "virtual:tenant";
const RESOLVED_ID = "\0" + VIRTUAL_ID;

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

export type TenantPluginOptions = {
  /** Varsayılan `process.env`. */
  env?: Record<string, string | undefined>;
  /** Varsayılan: Vite kökünden yukarı doğru `pnpm-workspace.yaml`. */
  repoRoot?: string;
  /** Marka dosyalarını Vite çıktısına yaz ve `index.html`'i düzenle (Vite SPA'ları). Astro bunu kendi yapar. */
  spa?: boolean;
};

/**
 * `TENANT=<slug>` ile `tenants/<slug>/tenant.json`'u okur ve doğrular.
 * - `virtual:tenant`: yalnızca public alanlar (`toPublicTenant`).
 * - Dev'de `/tenant/...` adresinden marka dosyalarını sunar; build'de çıktıya kopyalar.
 * - Çıktıda secret izi bulursa build'i durdurur.
 */
export function tenantPlugin(options: TenantPluginOptions = {}): Plugin {
  const spa = options.spa ?? true;
  let repoRoot = options.repoRoot ?? "";
  let tenant: TenantConfig;
  let pub: PublicTenant;
  let warned = false;

  const tenantDir = () => join(repoRoot, "tenants", tenant.slug);

  return {
    name: "cma:tenant",
    enforce: "pre",

    config(config) {
      repoRoot ||= findRepoRoot(config.root ?? process.cwd());
      const slug = resolveTenantSlug(options.env ?? process.env, repoRoot);
      tenant = loadTenant(slug, repoRoot);
      const missing = new Set(missingBrandFiles(tenant, repoRoot));
      pub = toPublicTenant(tenant, (rel) => !missing.has(`tenants/${tenant.slug}/${rel}`));
    },

    configResolved(config) {
      if (warned) return;
      warned = true;
      for (const file of missingBrandFiles(tenant, repoRoot)) {
        config.logger.warn(`[tenant] marka dosyası yok, atlanıyor: ${file}`);
      }
    },

    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },

    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const code =
        `export default ${JSON.stringify(pub)};\n` +
        `export const accentStyle = ${JSON.stringify(accentCss(pub.brand.accent))};`;
      const secrets = findSecrets(code);
      if (secrets.length) throw new Error(`[tenant] virtual:tenant secret içeriyor: ${secrets.join(", ")}`);
      return code;
    },

    configureServer(server) {
      server.watcher.add(join(tenantDir(), "tenant.json"));
      server.watcher.on("change", (file) => {
        if (file === join(tenantDir(), "tenant.json")) void server.restart();
      });
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (!url.startsWith(BRAND_BASE)) return next();
        const rel = decodeURIComponent(url.slice(BRAND_BASE.length));
        if (!brandFiles(tenant).includes(rel)) return next();
        const file = join(tenantDir(), rel);
        if (!existsSync(file)) return next();
        res.setHeader("Content-Type", MIME[extname(file).toLowerCase()] ?? "application/octet-stream");
        res.end(readFileSync(file));
      });
    },

    transformIndexHtml: spa
      ? (html) => {
          const tags: HtmlTagDescriptor[] = [
            { tag: "title", children: pub.name, injectTo: "head" },
            { tag: "style", children: accentCss(pub.brand.accent), injectTo: "head" },
          ];
          if (pub.brand.favicon) {
            tags.push({ tag: "link", attrs: { rel: "icon", href: pub.brand.favicon }, injectTo: "head" });
          }
          return { html: html.replace(/<html lang="[^"]*"/, `<html lang="${pub.i18n.defaultLocale}"`), tags };
        }
      : undefined,

    // Astro'da sunucu (prerender) chunk'ları da buradan geçer; Astro çıktısı astro:build:done'da taranır.
    generateBundle(_options, bundle) {
      if (!spa) return;
      const missing = new Set(missingBrandFiles(tenant, repoRoot));
      for (const rel of brandFiles(tenant)) {
        if (missing.has(`tenants/${tenant.slug}/${rel}`)) continue;
        this.emitFile({
          type: "asset",
          fileName: (BRAND_BASE + rel).slice(1),
          source: readFileSync(join(tenantDir(), rel)),
        });
      }
      for (const [fileName, out] of Object.entries(bundle)) {
        const text = out.type === "chunk" ? out.code : typeof out.source === "string" ? out.source : "";
        const secrets = findSecrets(text);
        if (secrets.length) this.error(`[tenant] ${fileName} secret izi içeriyor: ${secrets.join(", ")}`);
      }
      // Cloudflare Pages: güvenlik başlıkları (CSP inline vurgu stilini hash ile izinler) ve SPA yönlendirmesi
      this.emitFile({
        type: "asset",
        fileName: "_headers",
        source: headersFile({ supabaseUrl: pub.supabase.url, inlineStyles: [accentCss(pub.brand.accent)] }),
      });
      this.emitFile({ type: "asset", fileName: "_redirects", source: redirectsFile() });
    },
  };
}
