// Per-firm manifest (PWA, #24): the installed app opens the sign-in page of the firm it was installed from.
// Firm pages get a manifest generated at runtime and linked through a `blob:` URL (CSP `manifest-src 'self'
// blob:`); other pages use the build's `/manifest.webmanifest`. The manifest depends on the address only and
// never contains the QR token. Rationale: docs/architecture.md › PWA.
import { firmManifest } from "@cma/config/manifest";
import { manifest } from "virtual:pwa";
import { firmSlugFromPath } from "./platform.ts";

const STATIC_HREF = "/manifest.webmanifest";
let current: { json: string; url: string } | null = null;

/** Points `<link rel="manifest">` at the manifest for `pathname`. */
export function syncManifest(pathname: string): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) return;
  const slug = firmSlugFromPath(pathname);
  if (!slug) {
    if (current) URL.revokeObjectURL(current.url);
    current = null;
    if (link.getAttribute("href") !== STATIC_HREF) link.setAttribute("href", STATIC_HREF);
    return;
  }
  const json = JSON.stringify(firmManifest(manifest, { origin: window.location.origin, slug }));
  // Same content, same link: the browser does not re-read the manifest for nothing
  if (current?.json === json) return;
  const url = URL.createObjectURL(new Blob([json], { type: "application/manifest+json" }));
  link.setAttribute("href", url);
  if (current) URL.revokeObjectURL(current.url);
  current = { json, url };
}
