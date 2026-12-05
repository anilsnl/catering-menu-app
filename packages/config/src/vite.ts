import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { HtmlTagDescriptor, Plugin } from "vite";
import {
  BRAND_BASE,
  accentCss,
  brandFiles,
  brandUrl,
  findRepoRoot,
  loadTenant,
  missingBrandFiles,
  resolveTenantSlug,
  toPublicTenant,
  type PublicTenant,
  type TenantConfig,
} from "./index.ts";
import { headersFile, redirectsFile } from "./headers.ts";
import { appManifest, type WebManifest } from "./manifest.ts";
import {
  appIconErrors,
  precacheUrls,
  pwaHeadTags,
  serviceWorkerSource,
  swVersion,
  type PrecacheMode,
} from "./pwa.ts";
import { findSecrets } from "./secrets.ts";

export const VIRTUAL_ID = "virtual:tenant";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
export const VIRTUAL_PWA_ID = "virtual:pwa";
const RESOLVED_PWA_ID = "\0" + VIRTUAL_PWA_ID;
const MANIFEST_FILE = "manifest.webmanifest";
const SW_FILE = "sw.js";

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/** Installable app (PWA, #24): manifest, service worker, index.html tags. */
export type PwaOptions = {
  /** Manifest name; defaults to the tenant name. */
  name?: (t: PublicTenant) => string;
  /** Short name on the home screen; defaults to the tenant name. */
  shortName?: (t: PublicTenant) => string;
  description?: (t: PublicTenant) => string;
  /** Precached on install: `all` is the whole build (menu), `initial` the shell and initial load (admin). */
  precache: PrecacheMode;
  /** Firm pages link a runtime manifest through a `blob:` URL (menu); adds `blob:` to CSP `manifest-src`. */
  dynamicManifest?: boolean;
};

export type TenantPluginOptions = {
  /** Varsayılan `process.env`. */
  env?: Record<string, string | undefined>;
  /** Varsayılan: Vite kökünden yukarı doğru `pnpm-workspace.yaml`. */
  repoRoot?: string;
  /** Marka dosyalarını Vite çıktısına yaz ve `index.html`'i düzenle (Vite SPA'ları). Astro bunu kendi yapar. */
  spa?: boolean;
  /** Installable app: `manifest.webmanifest`, `sw.js`, `virtual:pwa` (SPA only). */
  pwa?: PwaOptions;
};

/**
 * `TENANT=<slug>` ile `tenants/<slug>/tenant.json`'u okur ve doğrular.
 * - `virtual:tenant`: yalnızca public alanlar (`toPublicTenant`).
 * - Dev'de `/tenant/...` adresinden marka dosyalarını sunar; build'de çıktıya kopyalar.
 * - Çıktıda secret izi bulursa build'i durdurur.
 * - `pwa`: manifest, service worker and `virtual:pwa` (docs/architecture.md › PWA).
 */
export function tenantPlugin(options: TenantPluginOptions = {}): Plugin {
  const spa = options.spa ?? true;
  const pwa = spa ? options.pwa : undefined;
  let repoRoot = options.repoRoot ?? "";
  let tenant: TenantConfig;
  let pub: PublicTenant;
  let manifest: WebManifest | undefined;
  let appleTouchIcon: string | undefined;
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
      const has = (rel: string) => !missing.has(`tenants/${tenant.slug}/${rel}`);
      pub = toPublicTenant(tenant, has);
      if (pwa) {
        const errors = appIconErrors(tenant, repoRoot);
        if (errors.length) throw new Error(`[tenant] invalid PWA icons:\n  - ${errors.join("\n  - ")}`);
        const { any192, any512, maskable512, appleTouch } = tenant.brand.appIcons ?? {};
        const url = (rel: string | undefined) => (rel && has(rel) ? brandUrl(rel) : undefined);
        manifest = appManifest({
          name: pwa.name?.(pub) ?? pub.name,
          shortName: pwa.shortName?.(pub) ?? pub.name,
          description: pwa.description?.(pub),
          lang: pub.i18n.defaultLocale,
          icons: { any192: url(any192), any512: url(any512), maskable512: url(maskable512) },
        });
        appleTouchIcon = url(appleTouch);
      }
    },

    configResolved(config) {
      if (warned) return;
      warned = true;
      for (const file of missingBrandFiles(tenant, repoRoot)) {
        config.logger.warn(`[tenant] marka dosyası yok, atlanıyor: ${file}`);
      }
      if (pwa && !tenant.brand.appIcons) {
        config.logger.warn(
          "[tenant] brand.appIcons missing: the manifest has no icons, the app cannot be installed",
        );
      }
    },

    resolveId(id) {
      if (id === VIRTUAL_PWA_ID) return RESOLVED_PWA_ID;
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },

    load(id) {
      if (id === RESOLVED_PWA_ID) {
        if (!manifest) throw new Error("[tenant] virtual:pwa requires tenantPlugin({ pwa })");
        return `export const manifest = ${JSON.stringify(manifest)};\n`;
      }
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
        if (manifest && url === `/${MANIFEST_FILE}`) {
          res.setHeader("Content-Type", "application/manifest+json");
          return res.end(JSON.stringify(manifest));
        }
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
          if (manifest) tags.push(...pwaHeadTags({ manifest, appleTouchIcon }));
          return { html: html.replace(/<html lang="[^"]*"/, `<html lang="${pub.i18n.defaultLocale}"`), tags };
        }
      : undefined,

    // Astro'da sunucu (prerender) chunk'ları da buradan geçer; Astro çıktısı astro:build:done'da taranır.
    // `post`: after index.html (vite:build-html) is in the bundle; the service worker's file list depends on it.
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        if (!spa) return;
        /** Files emitted in this hook (not necessarily in `bundle` yet); used for the file list and version. */
        const emitted: Record<string, string | Uint8Array> = {};
        const emit = (fileName: string, source: string | Uint8Array) => {
          emitted[fileName] = source;
          this.emitFile({ type: "asset", fileName, source });
        };
        const missing = new Set(missingBrandFiles(tenant, repoRoot));
        for (const rel of brandFiles(tenant)) {
          if (missing.has(`tenants/${tenant.slug}/${rel}`)) continue;
          emit((BRAND_BASE + rel).slice(1), readFileSync(join(tenantDir(), rel)));
        }
        for (const [fileName, out] of Object.entries(bundle)) {
          const text = out.type === "chunk" ? out.code : typeof out.source === "string" ? out.source : "";
          const secrets = findSecrets(text);
          if (secrets.length) this.error(`[tenant] ${fileName} contains a secret: ${secrets.join(", ")}`);
        }
        // Cloudflare Pages: security headers (the CSP allows the inline accent style by hash) and the SPA fallback
        emit(
          "_headers",
          headersFile({
            supabaseUrl: pub.supabase.url,
            inlineStyles: [accentCss(pub.brand.accent)],
            manifestBlob: pwa?.dynamicManifest,
            noCache: pwa ? [`/${SW_FILE}`, `/${MANIFEST_FILE}`] : [],
          }),
        );
        emit("_redirects", redirectsFile());
        if (!manifest || !pwa) return;
        emit(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`);
        const files: Record<string, string | Uint8Array> = {};
        for (const [fileName, out] of Object.entries(bundle)) {
          files[fileName] = out.type === "chunk" ? out.code : out.source;
        }
        Object.assign(files, emitted);
        const html = typeof files["index.html"] === "string" ? files["index.html"] : "";
        const precache = precacheUrls({ files: Object.keys(files), html, manifest, mode: pwa.precache });
        emit(SW_FILE, serviceWorkerSource({ version: swVersion(files), precache }));
      },
    },
  };
}
