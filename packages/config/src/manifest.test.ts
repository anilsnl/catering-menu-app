import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_BACKGROUND, LAUNCH_PARAM, appManifest, firmManifest, firmStartPath } from "./manifest.ts";

const icons = {
  any192: "/tenant/assets/app-icon-192.png",
  any512: "/tenant/assets/app-icon-512.png",
  maskable512: "/tenant/assets/app-icon-maskable-512.png",
};
const base = appManifest({ name: "Aroma Yemek", shortName: "Aroma Yemek", lang: "tr", icons });

describe("uygulama manifesti", () => {
  it("Chrome'un kurulabilirlik alanlarını içerir: ad, start_url, display, 192 ve 512 ikon", () => {
    expect(base).toMatchObject({
      id: "/",
      name: "Aroma Yemek",
      short_name: "Aroma Yemek",
      lang: "tr",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: APP_BACKGROUND,
      theme_color: APP_BACKGROUND,
    });
    expect(base).not.toHaveProperty("prefer_related_applications");
    expect(base.icons).toEqual([
      { src: icons.any192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icons.any512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icons.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });

  it("dosyası olmayan ikonu yazmaz", () => {
    const m = appManifest({ name: "A", shortName: "A", lang: "en", icons: { any192: icons.any192 } });
    expect(m.icons.map((i) => i.sizes)).toEqual(["192x192"]);
  });

  it("zemin rengi tasarım token'ıyla (--bg) aynı", () => {
    const tokens = readFileSync(new URL("../../ui/src/tokens.css", import.meta.url), "utf8");
    expect(tokens).toMatch(/--bg:\s*var\(--palette-black\)/);
    expect(tokens).toMatch(new RegExp(`--palette-black:\\s*${APP_BACKGROUND.slice(0, 4)}`, "i"));
  });
});

describe("firma manifesti", () => {
  const m = firmManifest(base, { origin: "https://menu.ornek.com", slug: "aksoy", qr: "t0k/en+1" });

  it("start_url firmanın giriş adresi; token ve ana ekran işareti sorguda", () => {
    const start = new URL(m.start_url);
    expect(start.origin).toBe("https://menu.ornek.com");
    expect(start.pathname).toBe("/aksoy");
    expect(start.searchParams.get("q")).toBe("t0k/en+1");
    expect(start.searchParams.get(LAUNCH_PARAM)).toBe("1");
  });

  it("id ve scope firmaya özel; blob: adresinden okunacağı için bütün adresler mutlak", () => {
    expect(m.id).toBe("https://menu.ornek.com/aksoy");
    expect(m.scope).toBe("https://menu.ornek.com/aksoy");
    expect(m.icons.every((i) => i.src.startsWith("https://menu.ornek.com/tenant/"))).toBe(true);
    // start_url scope içinde olmalı (yoksa tarayıcı scope'u yok sayar)
    expect(m.start_url.startsWith(m.scope)).toBe(true);
  });

  it("ad, renk ve görünüm temel manifestten gelir; temel manifest değişmez", () => {
    expect(m).toMatchObject({ name: base.name, display: "standalone", theme_color: APP_BACKGROUND });
    expect(base.start_url).toBe("/");
    expect(base.icons[0]!.src).toBe(icons.any192);
  });

  it("slug ve token adres için kodlanır", () => {
    expect(firmStartPath("a b", "x&y")).toBe(`/a%20b?q=x%26y&${LAUNCH_PARAM}=1`);
  });
});
