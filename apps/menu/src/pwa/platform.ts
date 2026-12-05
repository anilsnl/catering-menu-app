// Kurulum platformu ve kurulu uygulama tespiti (PWA, #24). Saf; ilk yükte küçük kalır.

/**
 * - `ios`: Safari ya da iOS'taki başka tarayıcı; programla kurulum yok, Paylaş → Ana Ekrana Ekle rehberi.
 * - `ios-webview` / `android-webview`: başka bir uygulamanın içindeki tarayıcı (Instagram, Facebook…);
 *   ana ekrana ekleme yok, Safari'de / Chrome'da açmaya yönlendirilir.
 * - `other`: Chromium vb.; `beforeinstallprompt` geldiyse sistem penceresi.
 */
export type InstallPlatform = "ios" | "ios-webview" | "android-webview" | "other";

/** Uygulama içi tarayıcıların kullanıcı ajanı işaretleri. */
const IN_APP =
  /\b(FBAN|FBAV|FBIOS|FB_IAB|Instagram|LinkedInApp|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|BytedanceWebview|Pinterest|GSA\/)/i;

export function installPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  // iPadOS masaüstü kipinde kendini Mac olarak tanıtır; dokunmatik olmasından ayrılır
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) {
    // WKWebView (uygulama içi) kullanıcı ajanında "Safari/" yoktur; iOS'taki Chrome/Firefox'ta vardır
    return IN_APP.test(ua) || !/Safari\//.test(ua) ? "ios-webview" : "ios";
  }
  if (/Android/.test(ua) && (/; wv\)/.test(ua) || IN_APP.test(ua))) return "android-webview";
  return "other";
}

type Win = {
  matchMedia(query: string): { matches: boolean };
  /** iOS Safari'de standart dışı `navigator.standalone`. */
  navigator: object;
};

/** Ana ekrandan açılmış kurulu uygulama: öneri hiç gösterilmez. */
export function isStandalone(win: Win): boolean {
  return (
    ["standalone", "fullscreen", "minimal-ui"].some((m) => win.matchMedia(`(display-mode: ${m})`).matches) ||
    (win.navigator as { standalone?: boolean }).standalone === true
  );
}

/** Android uygulama içi tarayıcıdan Chrome'u açan adres; Chrome yoksa aynı sayfa açılır. */
export function intentUrl(href: string): string {
  const u = new URL(href);
  return (
    `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.slice(0, -1)};` +
    `package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
  );
}

/** Adresin firma kısmı (`/<slug>/…`); kök ve `/k/<kod>` firma sayfası değildir. */
export function firmSlugFromPath(pathname: string): string | null {
  const first = pathname.split("/")[1];
  if (!first || first === "k") return null;
  return decodeURIComponent(first).toLowerCase();
}
