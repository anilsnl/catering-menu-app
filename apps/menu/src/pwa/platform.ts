// Install platform and installed-app detection (PWA, #24). Pure; stays small in the initial load.

/**
 * - `ios`: Safari or another iOS browser; no programmatic install, so a Share → Add to Home Screen guide.
 * - `ios-webview` / `android-webview`: a browser inside another app (Instagram, Facebook…); no home screen
 *   install, so the user is pointed to Safari / Chrome.
 * - `other`: Chromium etc.; the system prompt if `beforeinstallprompt` fired.
 */
export type InstallPlatform = "ios" | "ios-webview" | "android-webview" | "other";

/** User agent markers of in-app browsers. */
const IN_APP =
  /\b(FBAN|FBAV|FBIOS|FB_IAB|Instagram|LinkedInApp|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|BytedanceWebview|Pinterest|GSA\/)/i;

export function installPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  // iPadOS in desktop mode identifies as a Mac; told apart by its touch support
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) {
    // WKWebView (in-app) user agents lack "Safari/"; Chrome and Firefox on iOS have it
    return IN_APP.test(ua) || !/Safari\//.test(ua) ? "ios-webview" : "ios";
  }
  if (/Android/.test(ua) && (/; wv\)/.test(ua) || IN_APP.test(ua))) return "android-webview";
  return "other";
}

type Win = {
  matchMedia(query: string): { matches: boolean };
  /** Non-standard `navigator.standalone` in iOS Safari. */
  navigator: object;
};

/** An installed app opened from the home screen: never offer installing. */
export function isStandalone(win: Win): boolean {
  return (
    ["standalone", "fullscreen", "minimal-ui"].some((m) => win.matchMedia(`(display-mode: ${m})`).matches) ||
    (win.navigator as { standalone?: boolean }).standalone === true
  );
}

/** A URL that opens Chrome from an Android in-app browser; without Chrome the same page opens. */
export function intentUrl(href: string): string {
  const u = new URL(href);
  return (
    `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.slice(0, -1)};` +
    `package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
  );
}

/** The firm part of a path (`/<slug>/…`); the root and `/k/<code>` are not firm pages. */
export function firmSlugFromPath(pathname: string): string | null {
  const first = pathname.split("/")[1];
  if (!first || first === "k") return null;
  return decodeURIComponent(first).toLowerCase();
}
