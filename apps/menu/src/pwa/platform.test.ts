import { describe, expect, it } from "vitest";
import { firmSlugFromPath, installPlatform, intentUrl, isStandalone } from "./platform.ts";
import { INSTALL_SNOOZE_DAYS, installOffer, snooze } from "./policy.ts";

/** User agents in the format real devices send. */
const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1",
  ipadDesktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 389.0.0.29.82 (iPhone15,3; iOS 18_5; tr_TR; tr; scale=3.00; 1290x2796; 754013498)",
  iphoneFacebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0.38.101;FBBV/123;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBID/phone;FBLC/tr_TR;FBOP/5]",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
  androidInstagram:
    "Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.157 Mobile Safari/537.36 Instagram 389.0.0.42.81 Android (34/14; 480dpi; 1080x2340; samsung; SM-S911B; dm1q; qcom; tr_TR; 754013527)",
  androidFacebook:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.157 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0.47.109;]",
  desktopChrome:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
};

describe("installPlatform and helpers", () => {
  it("iOS Safari and other iOS browsers (16.4+ add from the Share menu): guide", () => {
    expect(installPlatform(UA.iphoneSafari)).toBe("ios");
    expect(installPlatform(UA.iphoneChrome)).toBe("ios");
    expect(installPlatform(UA.ipadDesktop, 5)).toBe("ios");
  });

  it("a Mac without touch is not iOS", () => {
    expect(installPlatform(UA.ipadDesktop, 0)).toBe("other");
  });

  it("in-app browsers (Instagram, Facebook, WKWebView, Android WebView): open in the browser", () => {
    expect(installPlatform(UA.iphoneInstagram)).toBe("ios-webview");
    expect(installPlatform(UA.iphoneFacebook)).toBe("ios-webview");
    expect(installPlatform(UA.androidInstagram)).toBe("android-webview");
    expect(installPlatform(UA.androidFacebook)).toBe("android-webview");
  });

  it("Chrome (Android, desktop): depends on beforeinstallprompt", () => {
    expect(installPlatform(UA.androidChrome)).toBe("other");
    expect(installPlatform(UA.desktopChrome)).toBe("other");
  });

  it("installed app: display-mode standalone or iOS navigator.standalone", () => {
    const media = (match: string) => (q: string) => ({ matches: q.includes(match) });
    expect(isStandalone({ matchMedia: media("standalone"), navigator: {} })).toBe(true);
    expect(isStandalone({ matchMedia: media("none"), navigator: { standalone: true } })).toBe(true);
    expect(isStandalone({ matchMedia: media("none"), navigator: {} })).toBe(false);
  });

  it("intentUrl: an Android intent URL that falls back to the same URL without Chrome", () => {
    const url = intentUrl("https://menu.example.com/aksoy");
    expect(url).toBe(
      "intent://menu.example.com/aksoy#Intent;scheme=https;package=com.android.chrome;" +
        "S.browser_fallback_url=https%3A%2F%2Fmenu.example.com%2Faksoy;end",
    );
  });
});

describe("firmSlugFromPath", () => {
  it("the first path segment is the firm; the root and /k/ codes are not", () => {
    expect(firmSlugFromPath("/aksoy")).toBe("aksoy");
    expect(firmSlugFromPath("/Aksoy/menu/onay")).toBe("aksoy");
    expect(firmSlugFromPath("/")).toBeNull();
    expect(firmSlugFromPath("/k/7Q4X9M")).toBeNull();
  });
});

describe("installOffer", () => {
  const now = Date.parse("2026-12-05T10:00:00Z");
  const base = {
    moment: true,
    standalone: false,
    platform: "other" as const,
    canPrompt: true,
    now,
  };
  const store = () => {
    const m = new Map<string, string>();
    return {
      persistent: true,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };

  it("is not offered before the moment (sign-in or first selection)", () => {
    expect(installOffer({ ...base, moment: false, storage: store() })).toBeNull();
  });

  it("is never offered in the installed app (standalone)", () => {
    expect(installOffer({ ...base, standalone: true, storage: store() })).toBeNull();
    expect(installOffer({ ...base, platform: "ios", standalone: true, storage: store() })).toBeNull();
  });

  it("on Chromium, is offered only when the system prompt is available (beforeinstallprompt)", () => {
    expect(installOffer({ ...base, storage: store() })).toBe("prompt");
    expect(installOffer({ ...base, canPrompt: false, storage: store() })).toBeNull();
  });

  it("offers the guide on iOS and the hand-off in in-app browsers", () => {
    expect(installOffer({ ...base, platform: "ios", canPrompt: false, storage: store() })).toBe("ios");
    expect(installOffer({ ...base, platform: "ios-webview", canPrompt: false, storage: store() })).toBe(
      "ios-webview",
    );
    expect(installOffer({ ...base, platform: "android-webview", canPrompt: false, storage: store() })).toBe(
      "android-webview",
    );
  });

  it(`"Not now" hides it for ${INSTALL_SNOOZE_DAYS} days, then offers again`, () => {
    const s = store();
    snooze(s, now);
    expect(installOffer({ ...base, storage: s, now: now + 86_400_000 })).toBeNull();
    expect(installOffer({ ...base, storage: s, now: now + INSTALL_SNOOZE_DAYS * 86_400_000 + 1 })).toBe(
      "prompt",
    );
  });

  it("is never offered again once installed (appinstalled)", () => {
    const s = store();
    s.setItem("cma.install.done", "1");
    expect(installOffer({ ...base, storage: s })).toBeNull();
  });

  it('is not offered when the browser blocks storage: it could not remember the user, nor "Not now" (#166)', () => {
    const blocked = { ...store(), persistent: false };
    expect(installOffer({ ...base, storage: blocked })).toBeNull();
    expect(installOffer({ ...base, platform: "ios", canPrompt: false, storage: blocked })).toBeNull();
    expect(
      installOffer({ ...base, platform: "android-webview", canPrompt: false, storage: blocked }),
    ).toBeNull();
  });
});
