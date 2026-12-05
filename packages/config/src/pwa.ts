// PWA build yardımcıları (#24): ikon denetimi, önbellek listesi, sürüm, service worker kaynağı ve
// index.html etiketleri. Vite eklentisi (`tenantPlugin({ pwa })`) kullanır. Gerekçe: docs/architecture.md › PWA
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { TenantConfig } from "./index.ts";
import { APP_BACKGROUND, type WebManifest } from "./manifest.ts";
import { initialScripts } from "./budget.ts";

/** `brand.appIcons` beklenen kare boyutları (px). */
export const APP_ICON_SIZES = { any192: 192, any512: 512, maskable512: 512, appleTouch: 180 } as const;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG başlığından (IHDR) genişlik ve yükseklik; PNG değilse null. */
export function pngSize(data: Uint8Array): { width: number; height: number } | null {
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (buf.toString("latin1", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Var olan ama yanlış boyutlu ya da PNG olmayan PWA ikonları (eksik dosya `missingBrandFiles`'ta). */
export function appIconErrors(t: TenantConfig, repoRoot: string): string[] {
  const icons = t.brand.appIcons;
  if (!icons) return [];
  return Object.entries(APP_ICON_SIZES).flatMap(([key, size]) => {
    const rel = icons[key as keyof typeof APP_ICON_SIZES];
    const file = join(repoRoot, "tenants", t.slug, rel);
    if (!existsSync(file)) return [];
    const where = `tenants/${t.slug}/${rel} (brand.appIcons.${key})`;
    const got = pngSize(readFileSync(file));
    if (!got) return [`${where}: PNG olmalı`];
    return got.width === size && got.height === size
      ? []
      : [`${where}: ${size}×${size} olmalı, dosya ${got.width}×${got.height}`];
  });
}

export type PrecacheMode = "all" | "initial";

/** Service worker'a, kurulumda önbelleğe yazılacak adresler. Kabuk (`index.html`) `/` adresiyle tutulur. */
export function precacheUrls({
  files,
  html,
  manifest,
  mode,
}: {
  /** Çıktı dosyaları (dist'e göre). */
  files: readonly string[];
  html: string;
  manifest: WebManifest;
  mode: PrecacheMode;
}): string[] {
  const skip = (f: string) =>
    f === "index.html" || f === "_headers" || f === "_redirects" || f === "sw.js" || f.endsWith(".map");
  const all = files.filter((f) => !skip(f)).map((f) => `/${f}`);
  if (mode === "all") return ["/", ...all.sort()];
  const referenced = new Set([
    ...initialScripts(html),
    ...[...html.matchAll(/<link[^>]+href="(\/[^"]+)"/g)].map((m) => m[1]!),
    ...manifest.icons.map((i) => i.src),
  ]);
  return ["/", ...all.filter((u) => referenced.has(u)).sort()];
}

/** İçerikten türeyen sürüm: herhangi bir çıktı dosyası değişince service worker da değişir. */
export function swVersion(files: Record<string, string | Uint8Array>): string {
  const h = createHash("sha256");
  for (const name of Object.keys(files).sort()) {
    h.update(name).update("\0").update(files[name]!).update("\0");
  }
  return h.digest("hex").slice(0, 12);
}

const SW_TEMPLATE = new URL("./sw.js", import.meta.url);

/** `dist/sw.js`: sürüm ve dosya listesi + elle yazılmış şablon (`sw.js`). */
export function serviceWorkerSource({ version, precache }: { version: string; precache: string[] }): string {
  return (
    `const VERSION = ${JSON.stringify(version)};\n` +
    `const PRECACHE = ${JSON.stringify(precache)};\n` +
    readFileSync(SW_TEMPLATE, "utf8")
  );
}

/** `index.html` `<head>` etiketleri: manifest, tema rengi, iOS ana ekran ikonu, adı ve durum çubuğu. */
export function pwaHeadTags({
  manifest,
  appleTouchIcon,
}: {
  manifest: WebManifest;
  appleTouchIcon?: string;
}) {
  const tag = (name: "link" | "meta", attrs: Record<string, string>) => ({
    tag: name,
    attrs,
    injectTo: "head" as const,
  });
  return [
    tag("link", { rel: "manifest", href: "/manifest.webmanifest" }),
    tag("meta", { name: "theme-color", content: APP_BACKGROUND }),
    ...(appleTouchIcon ? [tag("link", { rel: "apple-touch-icon", href: appleTouchIcon })] : []),
    tag("meta", { name: "apple-mobile-web-app-title", content: manifest.short_name }),
    // Koyu arayüz: siyah çubuk, beyaz yazı; içerik çubuğun altından başlar
    tag("meta", { name: "apple-mobile-web-app-status-bar-style", content: "black" }),
  ];
}
