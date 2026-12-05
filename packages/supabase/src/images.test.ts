import { describe, expect, it } from "vitest";
import {
  IMAGE_MIME,
  imageFileName,
  imageFormat,
  imageKey,
  imageSrcSet,
  imageUrl,
  logoBackdrop,
  withLogoBackdrop,
} from "./images";

describe("görsel adresleri", () => {
  it("public bucket adresi ve boyut", () => {
    expect(imageUrl("https://x.supabase.co/", "firm-logos", "f1/abc", 400)).toBe(
      "https://x.supabase.co/storage/v1/object/public/firm-logos/f1/abc/400.webp",
    );
  });
  it("srcset üç boyutu içerir", () => {
    expect(imageSrcSet("https://x.supabase.co", "dishes", "abc").split(", ")).toHaveLength(3);
  });
  it("anahtar yol dışına çıkamaz", () => {
    expect(() => imageUrl("https://x.supabase.co", "dishes", "../secret")).toThrow();
    expect(() => imageUrl("https://x.supabase.co", "dishes", "a?x=1")).toThrow();
    expect(() => imageUrl("https://x.supabase.co", "dishes", "abc.jpg")).toThrow();
  });
});

describe("görsel biçimi anahtarda (#73)", () => {
  const HASH = "0123456789abcdef0123456789abcdef";

  it("eski ve WebP anahtarı ekisizdir: adresler değişmez", () => {
    expect(imageKey(HASH, "webp")).toBe(HASH);
    expect(imageFormat(HASH)).toBe("webp");
    expect(imageUrl("https://x.supabase.co", "dishes", HASH, 800)).toBe(
      `https://x.supabase.co/storage/v1/object/public/dishes/${HASH}/800.webp`,
    );
  });

  it("WebP üretemeyen tarayıcıda JPEG: anahtar -jpg ile biter, dosyalar .jpg", () => {
    const key = imageKey(HASH, "jpeg");
    expect(key).toBe(`${HASH}-jpg`);
    expect(imageFormat(key)).toBe("jpeg");
    expect(imageUrl("https://x.supabase.co", "dishes", key, 400)).toBe(
      `https://x.supabase.co/storage/v1/object/public/dishes/${HASH}-jpg/400.jpg`,
    );
    expect(imageSrcSet("https://x.supabase.co", "dishes", key)).toBe(
      [400, 800, 1200]
        .map((s) => `https://x.supabase.co/storage/v1/object/public/dishes/${HASH}-jpg/${s}.jpg ${s}w`)
        .join(", "),
    );
  });

  it("saydamlık gereken bucket'ta PNG; klasörlü anahtar (firma logosu) da çalışır", () => {
    const key = imageKey(`f1/${HASH}`, "png");
    expect(key).toBe(`f1/${HASH}-png`);
    expect(imageFormat(key)).toBe("png");
    expect(imageUrl("https://x.supabase.co", "firm-logos", key, 400)).toMatch(
      /\/f1\/[0-9a-f]{32}-png\/400\.png$/,
    );
  });

  it("dosya adı ve MIME türü biçimden", () => {
    expect(imageFileName(1200, "webp")).toBe("1200.webp");
    expect(imageFileName(400, "jpeg")).toBe("400.jpg");
    expect(imageFileName(800, "png")).toBe("800.png");
    expect(IMAGE_MIME).toEqual({ webp: "image/webp", jpeg: "image/jpeg", png: "image/png" });
  });
});

describe("firma logosunun zemini anahtarda (#23)", () => {
  const HASH = "0123456789abcdef0123456789abcdef";
  const FIRM = "00000000-0000-0000-0000-00000000f001";
  /** `set_firm_logo`'nun kabul ettiği biçim (image_storage migration'ı). */
  const SERVER_KEY = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,64}$/;

  it("zemin gerekmiyorsa anahtar değişmez", () => {
    expect(withLogoBackdrop(`${FIRM}/${HASH}`, null)).toBe(`${FIRM}/${HASH}`);
    expect(logoBackdrop(`${FIRM}/${HASH}`)).toBeNull();
    expect(logoBackdrop(`${FIRM}/${HASH}-png`)).toBeNull();
  });

  it("açık ya da koyu zemin biçim ekinden önce yazılır; biçim ve adres bozulmaz", () => {
    for (const format of ["webp", "png", "jpeg"] as const) {
      for (const backdrop of ["light", "dark"] as const) {
        const key = withLogoBackdrop(imageKey(`${FIRM}/${HASH}`, format), backdrop);
        expect(logoBackdrop(key)).toBe(backdrop);
        expect(imageFormat(key)).toBe(format);
        expect(key).toMatch(SERVER_KEY);
        expect(imageUrl("https://x.supabase.co", "firm-logos", key, 400)).toMatch(
          new RegExp(`/firm-logos/${FIRM}/${HASH}_${backdrop}(-jpg|-png)?/400\\.(webp|png|jpg)$`),
        );
      }
    }
    expect(withLogoBackdrop(`${FIRM}/${HASH}-png`, "light")).toBe(`${FIRM}/${HASH}_light-png`);
  });

  it("eki tekrar yazmak ya da değiştirmek tek ek bırakır", () => {
    const light = withLogoBackdrop(`${FIRM}/${HASH}-png`, "light");
    expect(withLogoBackdrop(light, "light")).toBe(light);
    expect(withLogoBackdrop(light, "dark")).toBe(`${FIRM}/${HASH}_dark-png`);
    expect(withLogoBackdrop(light, null)).toBe(`${FIRM}/${HASH}-png`);
  });

  it("yalnızca son parçadaki ek sayılır", () => {
    expect(logoBackdrop(`x_light/${HASH}`)).toBeNull();
    expect(logoBackdrop(`${FIRM}/${HASH}_lightx`)).toBeNull();
  });
});
