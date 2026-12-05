import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { loadTenant } from "./index.ts";
import { tenantPlugin } from "./vite.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const env = { TENANT: "aroma-yemek" };

/** aroma-yemek tenant.json'u ve (istenirse) boş marka dosyaları olan geçici repo. */
function fixture(withAssets: boolean): string {
  const root = mkdtempSync(join(tmpdir(), "cma-vite-"));
  const dir = join(root, "tenants/aroma-yemek");
  cpSync(join(repoRoot, "tenants/aroma-yemek/tenant.json"), join(dir, "tenant.json"));
  if (withAssets) {
    const { brand } = loadTenant("aroma-yemek", repoRoot);
    for (const rel of [brand.logo, brand.favicon]) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), "x");
    }
  }
  return root;
}

type Hook = (...args: unknown[]) => unknown;
const ctx = {
  warn() {},
  error(e: unknown) {
    throw e;
  },
};
const call = (p: Plugin, name: keyof Plugin, ...args: unknown[]) => {
  const h = p[name] as Hook | { handler: Hook };
  return (typeof h === "function" ? h : h.handler).apply(ctx, args);
};
const build = { command: "build", mode: "production" };

type Tags = { tag: string; attrs?: Record<string, string>; children?: string }[];

describe("tenantPlugin", () => {
  it("TENANT yoksa anlaşılır bir hatayla durur", () => {
    const p = tenantPlugin({ env: {}, repoRoot });
    expect(() => call(p, "config", {}, build)).toThrow(/TENANT/);
  });

  it("virtual:tenant yalnızca public alanları verir", async () => {
    const p = tenantPlugin({ env, repoRoot });
    call(p, "config", {}, build);
    const id = call(p, "resolveId", "virtual:tenant") as string;
    expect(id).toBe("\0virtual:tenant");
    const code = (await call(p, "load", id)) as string;
    const mod = JSON.parse(
      code
        .split("\n")[0]!
        .replace(/^export default /, "")
        .replace(/;\s*$/, ""),
    );
    expect(mod.name.length).toBeGreaterThan(1);
    expect(mod.supabase).toEqual({ url: expect.any(String), anonKey: expect.any(String) });
    expect(code).not.toContain("cloudflare");
    expect(code).not.toContain("projectRef");
    expect(code).toMatch(/export const accentStyle = ".*--accent:/);
  });

  it("index.html'e dil, başlık, favicon ve --accent ekler", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(true) });
    call(p, "config", {}, build);
    const out = call(p, "transformIndexHtml", '<html lang="x"><head></head><body></body></html>') as {
      html: string;
      tags: Tags;
    };
    expect(out.html).toContain('<html lang="tr">');
    expect(out.tags.find((t) => t.tag === "title")?.children).toBeTruthy();
    expect(out.tags.find((t) => t.tag === "link")?.attrs?.href).toMatch(/^\/tenant\//);
    expect(out.tags.find((t) => t.tag === "style")?.children).toMatch(/--accent:#[0-9A-F]{6}/i);
  });

  it("marka dosyası yoksa favicon bağlantısı eklemez", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const out = call(p, "transformIndexHtml", "<html><head></head></html>") as { tags: Tags };
    expect(out.tags.some((t) => t.tag === "link")).toBe(false);
  });

  it("çıktıda secret izi varsa build'i durdurur", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const bundle = { "a.js": { type: "chunk", code: 'const k="sb_secret_N7UND0UgjKTVK-Uodkm0Hg"' } };
    expect(() => call(p, "generateBundle", {}, bundle)).toThrow(/a\.js.*sb_secret_/);
  });

  it("Cloudflare Pages için _headers (CSP, vurgu stilinin hash'i) ve _redirects yazar", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const emitted: { fileName: string; source: string }[] = [];
    const h = (p.generateBundle as { handler: Hook }).handler;
    h.call({ ...ctx, emitFile: (f: { fileName: string; source: string }) => emitted.push(f) }, {}, {});
    const headers = emitted.find((f) => f.fileName === "_headers")?.source ?? "";
    const { supabase, brand } = loadTenant("aroma-yemek", repoRoot);
    expect(headers).toContain(`connect-src 'self' ${supabase.url}`);
    expect(headers).toMatch(/style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    expect(headers).toContain("frame-ancestors 'none'");
    expect(brand.accent).toBeTruthy();
    expect(emitted.find((f) => f.fileName === "_redirects")?.source).toBe("/* /index.html 200\n");
  });
});

describe("tenantPlugin({ pwa })", () => {
  const pwa = { precache: "all" as const, dynamicManifest: true, description: () => "Description" };
  const HTML =
    '<html><head><script type="module" crossorigin src="/assets/index-A1.js"></script></head></html>';
  /** Runs generateBundle (post); returns emitted files as name → content. */
  function emit(p: Plugin, bundle: Record<string, unknown>) {
    const out: Record<string, string> = {};
    const h = p.generateBundle as { handler: Hook; order?: string };
    expect(h.order).toBe("post"); // after index.html (vite:build-html) is in the bundle
    h.handler.call(
      {
        ...ctx,
        emitFile: (f: { fileName: string; source: string | Uint8Array }) =>
          (out[f.fileName] = typeof f.source === "string" ? f.source : `<${f.source.length} bytes>`),
      },
      {},
      bundle,
    );
    return out;
  }
  const bundle = () => ({
    "index.html": { type: "asset", fileName: "index.html", source: HTML },
    "assets/index-A1.js": { type: "chunk", fileName: "assets/index-A1.js", code: "console.log(1)" },
    "assets/menu-B2.js": { type: "chunk", fileName: "assets/menu-B2.js", code: "console.log(2)" },
  });

  it("adds the manifest, theme color and iOS tags to index.html", () => {
    const p = tenantPlugin({ env, repoRoot, pwa });
    call(p, "config", {}, build);
    const out = call(p, "transformIndexHtml", "<html><head></head></html>") as { tags: Tags };
    const find = (k: string, v: string) => out.tags.find((t) => t.attrs?.[k] === v)?.attrs;
    expect(find("rel", "manifest")?.href).toBe("/manifest.webmanifest");
    expect(find("name", "theme-color")?.content).toBe("#000000");
    expect(find("rel", "apple-touch-icon")?.href).toBe("/tenant/assets/apple-touch-icon.png");
    expect(find("name", "apple-mobile-web-app-title")?.content).toBe("Aroma Yemek");
  });

  it("emits manifest.webmanifest (tenant name, icons) and sw.js (version + file list)", () => {
    const p = tenantPlugin({ env, repoRoot, pwa });
    call(p, "config", {}, build);
    const out = emit(p, bundle());
    const manifest = JSON.parse(out["manifest.webmanifest"]!);
    expect(manifest).toMatchObject({ name: "Aroma Yemek", start_url: "/", display: "standalone" });
    expect(manifest.description).toBe("Description");
    expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
    const sw = out["sw.js"]!;
    expect(sw).toMatch(/^const VERSION = "[0-9a-f]{12}";/);
    const precache = JSON.parse(/const PRECACHE = (\[.*\]);/.exec(sw)![1]!) as string[];
    expect(precache).toEqual(
      expect.arrayContaining([
        "/",
        "/assets/index-A1.js",
        "/assets/menu-B2.js",
        "/manifest.webmanifest",
        "/tenant/assets/app-icon-192.png",
      ]),
    );
    expect(precache).not.toContain("/index.html");
    expect(out["_headers"]).toContain("manifest-src 'self' blob:");
    expect(out["_headers"]).toContain("/sw.js\n  Cache-Control: no-cache");
  });

  it("changes the sw.js version when content changes", () => {
    const p = tenantPlugin({ env, repoRoot, pwa });
    call(p, "config", {}, build);
    const version = (b: Record<string, unknown>) => /VERSION = "(\w+)"/.exec(emit(p, b)["sw.js"]!)![1];
    const changed = { ...bundle(), "assets/menu-B2.js": { type: "chunk", code: "console.log(3)" } };
    expect(version(bundle())).toBe(version(bundle()));
    expect(version(changed)).not.toBe(version(bundle()));
  });

  it("virtual:pwa temel manifesti verir", async () => {
    const p = tenantPlugin({ env, repoRoot, pwa });
    call(p, "config", {}, build);
    const id = call(p, "resolveId", "virtual:pwa") as string;
    const code = (await call(p, "load", id)) as string;
    const manifest = JSON.parse(code.replace(/^export const manifest = /, "").replace(/;\s*$/, ""));
    expect(manifest.id).toBe("/");
    expect(manifest.icons).toHaveLength(3);
  });

  it("fails the build on an icon of the wrong size", () => {
    const root = fixture(true);
    const icons = loadTenant("aroma-yemek", repoRoot).brand.appIcons!;
    for (const rel of Object.values(icons)) {
      mkdirSync(dirname(join(root, "tenants/aroma-yemek", rel)), { recursive: true });
      cpSync(join(repoRoot, "tenants/aroma-yemek", icons.any512), join(root, "tenants/aroma-yemek", rel));
    }
    const p = tenantPlugin({ env, repoRoot: root, pwa });
    expect(() => call(p, "config", {}, build)).toThrow(/any192.*192×192/s);
  });

  it("emits no manifest or service worker without the pwa option, and no blob: in the CSP", () => {
    const p = tenantPlugin({ env, repoRoot: fixture(false) });
    call(p, "config", {}, build);
    const out = emit(p, bundle());
    expect(out["manifest.webmanifest"]).toBeUndefined();
    expect(out["sw.js"]).toBeUndefined();
    expect(out["_headers"]).toContain("manifest-src 'self';");
  });
});
