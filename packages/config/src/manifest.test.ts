import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_BACKGROUND, appManifest, firmManifest } from "./manifest.ts";

const icons = {
  any192: "/tenant/assets/app-icon-192.png",
  any512: "/tenant/assets/app-icon-512.png",
  maskable512: "/tenant/assets/app-icon-maskable-512.png",
};
const base = appManifest({ name: "Aroma Yemek", shortName: "Aroma Yemek", lang: "tr", icons });

describe("appManifest", () => {
  it("contains the fields Chrome needs for installability: name, start_url, display, 192 and 512 icons", () => {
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

  it("omits icons whose file does not exist", () => {
    const m = appManifest({ name: "A", shortName: "A", lang: "en", icons: { any192: icons.any192 } });
    expect(m.icons.map((i) => i.sizes)).toEqual(["192x192"]);
  });

  it("uses the background design token (--bg) for theme and background colors", () => {
    const tokens = readFileSync(new URL("../../ui/src/tokens.css", import.meta.url), "utf8");
    expect(tokens).toMatch(/--bg:\s*var\(--palette-black\)/);
    expect(tokens).toMatch(new RegExp(`--palette-black:\\s*${APP_BACKGROUND.slice(0, 4)}`, "i"));
  });
});

describe("firmManifest", () => {
  const m = firmManifest(base, { origin: "https://menu.example.com", slug: "aksoy" });

  it("starts the installed app on the firm's sign-in page, with no query string", () => {
    expect(m.start_url).toBe("https://menu.example.com/aksoy");
    expect(new URL(m.start_url).search).toBe("");
  });

  it("uses a firm-specific id and scope; every URL is absolute because the manifest is read from blob:", () => {
    expect(m.id).toBe("https://menu.example.com/aksoy");
    expect(m.scope).toBe("https://menu.example.com/aksoy");
    expect(m.icons.every((i) => i.src.startsWith("https://menu.example.com/tenant/"))).toBe(true);
    // start_url must be inside scope, otherwise browsers ignore the scope
    expect(m.start_url.startsWith(m.scope)).toBe(true);
  });

  it("takes name, colors and display from the base manifest without mutating it", () => {
    expect(m).toMatchObject({ name: base.name, display: "standalone", theme_color: APP_BACKGROUND });
    expect(base.start_url).toBe("/");
    expect(base.icons[0]!.src).toBe(icons.any192);
  });

  it("percent-encodes the slug", () => {
    expect(firmManifest(base, { origin: "https://menu.example.com", slug: "a b?q=x" }).start_url).toBe(
      "https://menu.example.com/a%20b%3Fq%3Dx",
    );
  });
});
