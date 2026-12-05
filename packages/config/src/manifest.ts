// Web app manifest (PWA, #24). Pure module: runs at build time (the Vite plugin writes
// `manifest.webmanifest`) and in the browser (the menu's per-firm manifest).
// Rationale: docs/architecture.md › PWA.

/** Background of both apps (`tokens.css › --bg`): `theme_color`, `background_color`, iOS status bar. */
export const APP_BACKGROUND = "#000000";

export type ManifestIcon = { src: string; sizes: string; type: "image/png"; purpose: "any" | "maskable" };

export type WebManifest = {
  id: string;
  name: string;
  short_name: string;
  description?: string;
  lang: string;
  dir: "ltr";
  start_url: string;
  scope: string;
  display: "standalone";
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
};

/** Icon URLs for the manifest; an icon without a file is left out. */
export type ManifestIcons = { any192?: string; any512?: string; maskable512?: string };

export function appManifest({
  name,
  shortName,
  description,
  lang,
  icons,
}: {
  name: string;
  shortName: string;
  description?: string;
  lang: string;
  icons: ManifestIcons;
}): WebManifest {
  const icon = (src: string | undefined, size: number, purpose: ManifestIcon["purpose"]) =>
    src ? [{ src, sizes: `${size}x${size}`, type: "image/png" as const, purpose }] : [];
  return {
    id: "/",
    name,
    short_name: shortName,
    ...(description ? { description } : {}),
    lang,
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: APP_BACKGROUND,
    theme_color: APP_BACKGROUND,
    icons: [
      ...icon(icons.any192, 192, "any"),
      ...icon(icons.any512, 512, "any"),
      ...icon(icons.maskable512, 512, "maskable"),
    ],
  };
}

/**
 * Manifest for a firm's pages: the installed app opens that firm's sign-in page (`/<slug>`).
 *
 * The QR token is deliberately not part of the manifest. The manifest leaves the page: Android sends it to
 * the WebAPK minting service and the OS keeps `start_url` for the lifetime of the install. The token stays in
 * device storage only (docs/architecture.md › Menu sign-in); where that storage is empty (iOS home screen
 * apps do not share Safari's storage) the sign-in page asks for the firm code once.
 *
 * The manifest is served from a `blob:` URL, which cannot resolve relative URLs, so every URL is absolute.
 */
export function firmManifest(
  base: WebManifest,
  { origin, slug }: { origin: string; slug: string },
): WebManifest {
  const abs = (path: string) => new URL(path, origin).href;
  const home = abs(`/${encodeURIComponent(slug)}`);
  return {
    ...base,
    id: home,
    start_url: home,
    scope: home,
    icons: base.icons.map((i) => ({ ...i, src: abs(i.src) })),
  };
}
