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

describe("PWA ikonları", () => {
  it("PNG boyutunu başlıktan okur; PNG değilse null", () => {
    expect(pngSize(readFileSync(join(assets, "app-icon-192.png")))).toEqual({ width: 192, height: 192 });
    expect(pngSize(readFileSync(join(assets, "app-icon.svg")))).toBeNull();
  });

  it("tenant ikonları beklenen boyutlarda", () => {
    expect(APP_ICON_SIZES).toEqual({ any192: 192, any512: 512, maskable512: 512, appleTouch: 180 });
    expect(appIconErrors(loadTenant("aroma-yemek", repoRoot), repoRoot)).toEqual([]);
  });

  it("ikon tanımlı değilse boyut hatası yok (kurulamaz uyarısı build'de ve tenant:validate'te)", () => {
    const t = loadTenant("aroma-yemek", repoRoot);
    expect(appIconErrors({ ...t, brand: { ...t.brand, appIcons: undefined } }, repoRoot)).toEqual([]);
  });

  it("yanlış boyutlu ya da PNG olmayan ikonu yoluyla bildirir", () => {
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

describe("önbellek listesi", () => {
  it("all: kabuk (/) ve bütün derleme dosyaları; index.html, Pages dosyaları, sw.js ve kaynak haritası hariç", () => {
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

  it("initial: kabuk, index.html'in istediği dosyalar ve manifest ikonları; tembel parçalar istendikçe", () => {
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

describe("sürüm", () => {
  const files = { "index.html": "<html>", "assets/a.js": "a", "tenant/x.png": new Uint8Array([1, 2]) };
  it("içerikten türer: aynı içerik aynı sürüm, herhangi bir dosya değişince yeni sürüm", () => {
    const v = swVersion(files);
    expect(v).toMatch(/^[0-9a-f]{12}$/);
    expect(swVersion({ ...files })).toBe(v);
    expect(swVersion({ ...files, "assets/a.js": "b" })).not.toBe(v);
    expect(swVersion({ ...files, "tenant/x.png": new Uint8Array([1, 3]) })).not.toBe(v);
  });
});

describe("service worker kaynağı", () => {
  it("sürümü ve listeyi başa yazar; bağımlılık ve import yok, geçerli JavaScript", () => {
    const src = serviceWorkerSource({ version: "abc", precache: ["/", "/a.js"] });
    expect(src).toContain('const VERSION = "abc";');
    expect(src).toContain('const PRECACHE = ["/","/a.js"];');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toContain("importScripts");
    expect(() => new Function(src)).not.toThrow();
  });
});

describe("index.html etiketleri", () => {
  it("manifest, tema rengi, iOS ikonu, başlık ve durum çubuğu", () => {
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
