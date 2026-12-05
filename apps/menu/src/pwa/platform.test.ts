import { describe, expect, it } from "vitest";
import { firmSlugFromPath, installPlatform, intentUrl, isStandalone } from "./platform.ts";
import { INSTALL_SNOOZE_DAYS, installOffer, snooze } from "./policy.ts";

/** Gerçek cihazlardan alınmış biçimde kullanıcı ajanları. */
export const UA = {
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

describe("kurulum platformu", () => {
  it("iOS Safari ve iOS'taki diğer tarayıcılar (16.4+ Paylaş menüsünden ekler): rehber", () => {
    expect(installPlatform(UA.iphoneSafari)).toBe("ios");
    expect(installPlatform(UA.iphoneChrome)).toBe("ios");
    expect(installPlatform(UA.ipadDesktop, 5)).toBe("ios");
  });

  it("dokunmatik olmayan Mac iOS değildir", () => {
    expect(installPlatform(UA.ipadDesktop, 0)).toBe("other");
  });

  it("uygulama içi tarayıcı (Instagram, Facebook, WKWebView, Android WebView): tarayıcıda aç", () => {
    expect(installPlatform(UA.iphoneInstagram)).toBe("ios-webview");
    expect(installPlatform(UA.iphoneFacebook)).toBe("ios-webview");
    expect(installPlatform(UA.androidInstagram)).toBe("android-webview");
    expect(installPlatform(UA.androidFacebook)).toBe("android-webview");
  });

  it("Chrome (Android, masaüstü): beforeinstallprompt'a bağlı", () => {
    expect(installPlatform(UA.androidChrome)).toBe("other");
    expect(installPlatform(UA.desktopChrome)).toBe("other");
  });

  it("kurulu uygulama: display-mode standalone ya da iOS navigator.standalone", () => {
    const media = (match: string) => (q: string) => ({ matches: q.includes(match) });
    expect(isStandalone({ matchMedia: media("standalone"), navigator: {} })).toBe(true);
    expect(isStandalone({ matchMedia: media("hiçbiri"), navigator: { standalone: true } })).toBe(true);
    expect(isStandalone({ matchMedia: media("hiçbiri"), navigator: {} })).toBe(false);
  });

  it("Chrome'da aç: Android intent adresi, Chrome yoksa aynı adrese düşer", () => {
    const url = intentUrl("https://menu.ornek.com/aksoy?q=t0k");
    expect(url).toBe(
      "intent://menu.ornek.com/aksoy?q=t0k#Intent;scheme=https;package=com.android.chrome;" +
        "S.browser_fallback_url=https%3A%2F%2Fmenu.ornek.com%2Faksoy%3Fq%3Dt0k;end",
    );
  });
});

describe("firma adresi", () => {
  it("ilk yol parçası firma; kök ve /k/ kodu firma değil", () => {
    expect(firmSlugFromPath("/aksoy")).toBe("aksoy");
    expect(firmSlugFromPath("/Aksoy/menu/onay")).toBe("aksoy");
    expect(firmSlugFromPath("/")).toBeNull();
    expect(firmSlugFromPath("/k/7Q4X9M")).toBeNull();
  });
});

describe("öneri kuralı", () => {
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
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("an gelmeden (giriş ya da ilk seçim) önerilmez", () => {
    expect(installOffer({ ...base, moment: false, storage: store() })).toBeNull();
  });

  it("kurulu uygulamada (standalone) hiç önerilmez", () => {
    expect(installOffer({ ...base, standalone: true, storage: store() })).toBeNull();
    expect(installOffer({ ...base, platform: "ios", standalone: true, storage: store() })).toBeNull();
  });

  it("Chromium'da yalnızca sistem penceresi açılabiliyorsa (beforeinstallprompt) önerilir", () => {
    expect(installOffer({ ...base, storage: store() })).toBe("prompt");
    expect(installOffer({ ...base, canPrompt: false, storage: store() })).toBeNull();
  });

  it("iOS'ta rehber, uygulama içi tarayıcıda yönlendirme", () => {
    expect(installOffer({ ...base, platform: "ios", canPrompt: false, storage: store() })).toBe("ios");
    expect(installOffer({ ...base, platform: "ios-webview", canPrompt: false, storage: store() })).toBe(
      "ios-webview",
    );
    expect(installOffer({ ...base, platform: "android-webview", canPrompt: false, storage: store() })).toBe(
      "android-webview",
    );
  });

  it(`"Şimdi değil": ${INSTALL_SNOOZE_DAYS} gün gösterilmez, sonra yeniden`, () => {
    const s = store();
    snooze(s, now);
    expect(installOffer({ ...base, storage: s, now: now + 86_400_000 })).toBeNull();
    expect(installOffer({ ...base, storage: s, now: now + INSTALL_SNOOZE_DAYS * 86_400_000 + 1 })).toBe(
      "prompt",
    );
  });

  it("kurulduysa (appinstalled) bir daha önerilmez", () => {
    const s = store();
    s.setItem("cma.install.done", "1");
    expect(installOffer({ ...base, storage: s })).toBeNull();
  });
});
