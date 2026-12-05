// Web uygulama manifesti (PWA, #24). Saf modül: build'de (Vite eklentisi `manifest.webmanifest` yazar) ve
// tarayıcıda (menü, firma sayfasının manifesti) çalışır. Gerekçe: docs/architecture.md › PWA.

/** Uygulamaların zemini (`tokens.css › --bg`): `theme_color`, `background_color`, durum çubuğu. */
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

/** Manifest ikonlarının adresleri (dosyası olmayan yazılmaz). */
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
 * Ana ekrandan açılışı işaretleyen sorgu parametresi. Giriş ekranı bu işaretle gelen (kurulumdaki) token
 * yerine cihazda saklanan daha yeni token'ı kullanır (QR yenilendiyse eski `start_url` onu ezmesin).
 */
export const LAUNCH_PARAM = "uygulama";

/** Kurulu uygulamanın açılış adresi: firmanın giriş ekranı, QR token'ıyla. */
export function firmStartPath(slug: string, qr: string): string {
  return `/${encodeURIComponent(slug)}?${new URLSearchParams({ q: qr, [LAUNCH_PARAM]: "1" })}`;
}

/**
 * Firma sayfasının manifesti: uygulama hangi firmanın QR'ından kurulduysa ana ekrandan o firmanın girişi açılır.
 * iOS'ta ana ekran uygulamasının depolaması Safari'den ayrı olduğu için token `start_url`'de taşınır.
 * Manifest `blob:` adresinden okunur; göreli adres çözülemeyeceği için bütün adresler mutlaktır.
 */
export function firmManifest(
  base: WebManifest,
  { origin, slug, qr }: { origin: string; slug: string; qr: string },
): WebManifest {
  const abs = (path: string) => new URL(path, origin).href;
  const home = abs(`/${encodeURIComponent(slug)}`);
  return {
    ...base,
    id: home,
    start_url: abs(firmStartPath(slug, qr)),
    scope: home,
    icons: base.icons.map((i) => ({ ...i, src: abs(i.src) })),
  };
}
