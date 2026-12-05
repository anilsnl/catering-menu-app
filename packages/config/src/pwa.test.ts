import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadTenant } from "./index.ts";
import {
  APP_ICON_SIZES,
  appIconErrors,
  pngSize,
  precacheUrls,
  pwaHeadTags,
  serviceWorkerSource,
  swVersion,
} from "./pwa.ts";
import { appManifest } from "./manifest.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const assets = join(repoRoot, "tenants/aroma-yemek/assets");

describe("PWA icons", () => {
  it("reads the PNG size from the header; null for non-PNG data", () => {
    expect(pngSize(readFileSync(join(assets, "app-icon-192.png")))).toEqual({ width: 192, height: 192 });
    expect(pngSize(readFileSync(join(assets, "app-icon.svg")))).toBeNull();
  });

  it("the tenant's icons have the expected sizes", () => {
    expect(APP_ICON_SIZES).toEqual({ any192: 192, any512: 512, maskable512: 512, appleTouch: 180 });
    expect(appIconErrors(loadTenant("aroma-yemek", repoRoot), repoRoot)).toEqual([]);
  });

  it("reports no size errors without icons (the not-installable warning comes from the build and tenant:validate)", () => {
    const t = loadTenant("aroma-yemek", repoRoot);
    expect(appIconErrors({ ...t, brand: { ...t.brand, appIcons: undefined } }, repoRoot)).toEqual([]);
  });

  it("reports an icon of the wrong size or format with its path", () => {
    const root = mkdtempSync(join(tmpdir(), "cma-pwa-"));
    cpSync(join(repoRoot, "tenants/aroma-yemek"), join(root, "tenants/aroma-yemek"), { recursive: true });
    const t = loadTenant("aroma-yemek", root);
    const icons = t.brand.appIcons!;
    cpSync(join(assets, "app-icon-512.png"), join(root, "tenants/aroma-yemek", icons.any192));
    cpSync(join(assets, "app-icon.svg"), join(root, "tenants/aroma-yemek", icons.appleTouch));
    const errors = appIconErrors(t, root);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/brand\.appIcons\.any192.*192×192.*512×512/);
    expect(errors[1]).toMatch(/brand\.appIcons\.appleTouch.*PNG/);
  });
});

const HTML = `<!doctype html><html><head>
<script type="module" crossorigin src="/assets/index-A1.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-B2.css">
<link rel="icon" href="/tenant/assets/favicon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/tenant/assets/apple-touch-icon.png">
</head></html>`;
const FILES = [
  "index.html",
  "assets/index-A1.js",
  "assets/index-B2.css",
  "assets/menu-C3.js",
  "assets/menu-C3.js.map",
  "tenant/assets/favicon.png",
  "tenant/assets/logo.svg",
  "tenant/assets/apple-touch-icon.png",
  "tenant/assets/app-icon-192.png",
  "manifest.webmanifest",
  "_headers",
  "_redirects",
  "sw.js",
];
const manifest = appManifest({
  name: "A",
  shortName: "A",
  lang: "tr",
  icons: { any192: "/tenant/assets/app-icon-192.png" },
});

describe("precacheUrls", () => {
  it("all: the shell (/) and every build file, except index.html, Pages files, sw.js and source maps", () => {
    expect(precacheUrls({ files: FILES, html: HTML, manifest, mode: "all" })).toEqual([
      "/",
      "/assets/index-A1.js",
      "/assets/index-B2.css",
      "/assets/menu-C3.js",
      "/manifest.webmanifest",
      "/tenant/assets/app-icon-192.png",
      "/tenant/assets/apple-touch-icon.png",
      "/tenant/assets/favicon.png",
      "/tenant/assets/logo.svg",
    ]);
  });

  it("initial: the shell, files referenced by index.html and manifest icons; lazy chunks are cached on use", () => {
    expect(precacheUrls({ files: FILES, html: HTML, manifest, mode: "initial" })).toEqual([
      "/",
      "/assets/index-A1.js",
      "/assets/index-B2.css",
      "/manifest.webmanifest",
      "/tenant/assets/app-icon-192.png",
      "/tenant/assets/apple-touch-icon.png",
      "/tenant/assets/favicon.png",
    ]);
  });
});

describe("swVersion", () => {
  const files = { "index.html": "<html>", "assets/a.js": "a", "tenant/x.png": new Uint8Array([1, 2]) };
  it("derives from content: same content, same version; any file change, new version", () => {
    const v = swVersion(files);
    expect(v).toMatch(/^[0-9a-f]{12}$/);
    expect(swVersion({ ...files })).toBe(v);
    expect(swVersion({ ...files, "assets/a.js": "b" })).not.toBe(v);
    expect(swVersion({ ...files, "tenant/x.png": new Uint8Array([1, 3]) })).not.toBe(v);
  });
});

describe("serviceWorkerSource", () => {
  it("prepends version and list; no dependencies or imports, valid JavaScript", () => {
    const src = serviceWorkerSource({ version: "abc", precache: ["/", "/a.js"] });
    expect(src).toContain('const VERSION = "abc";');
    expect(src).toContain('const PRECACHE = ["/","/a.js"];');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toContain("importScripts");
    expect(() => new Function(src)).not.toThrow();
  });
});

describe("pwaHeadTags", () => {
  it("manifest, theme color, iOS icon, title and status bar", () => {
    const tags = pwaHeadTags({ manifest, appleTouchIcon: "/tenant/assets/apple-touch-icon.png" });
    const attrs = tags.map((t) => t.attrs);
    expect(attrs).toEqual([
      { rel: "manifest", href: "/manifest.webmanifest" },
      { name: "theme-color", content: "#000000" },
      { rel: "apple-touch-icon", href: "/tenant/assets/apple-touch-icon.png" },
      { name: "apple-mobile-web-app-title", content: "A" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
    ]);
  });
});
