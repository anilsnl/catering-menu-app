// Firma sayfasının manifesti (PWA, #24): uygulama hangi firmanın QR'ından kurulduysa ana ekrandan o firmanın
// girişi açılır. Manifest çalışma zamanında üretilir ve `blob:` adresiyle bağlanır (CSP `manifest-src 'self'
// blob:`). Firma dışı sayfalarda build'deki `/manifest.webmanifest`. Gerekçe: docs/architecture.md › PWA
import { firmManifest } from "@cma/config/manifest";
import { manifest } from "virtual:pwa";
import { firmSlugFromPath } from "./platform.ts";

const STATIC_HREF = "/manifest.webmanifest";
let current: { json: string; url: string } | null = null;

/** Adrese göre manifest bağlantısını günceller. `qrFor`: firma için cihazda saklanan QR token'ı. */
export function syncManifest(pathname: string, qrFor: (slug: string) => string | null): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) return;
  const slug = firmSlugFromPath(pathname);
  const qr = slug ? qrFor(slug) : null;
  if (!slug || !qr) {
    if (current) URL.revokeObjectURL(current.url);
    current = null;
    if (link.getAttribute("href") !== STATIC_HREF) link.setAttribute("href", STATIC_HREF);
    return;
  }
  const json = JSON.stringify(firmManifest(manifest, { origin: window.location.origin, slug, qr }));
  // Aynı içerik için bağlantı değişmez: tarayıcı manifesti boşuna yeniden okumaz
  if (current?.json === json) return;
  const url = URL.createObjectURL(new Blob([json], { type: "application/manifest+json" }));
  link.setAttribute("href", url);
  if (current) URL.revokeObjectURL(current.url);
  current = { json, url };
}
