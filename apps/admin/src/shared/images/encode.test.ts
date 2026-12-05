// Görsel kodlama kuralları (#73): biçim seçimi, boyut sınırına göre kalite, içerik anahtarı ve
// kaynak denetimi. Tarayıcı (canvas) gerektirmeyen kısım; tarayıcıdaki yol e2e'de (dishes, packages).
import { describe, expect, it } from "vitest";
import {
  BUCKET_RULES,
  ImageError,
  MAX_SOURCE_BYTES,
  QUALITIES,
  TARGET_BYTES,
  checkFile,
  chooseFormat,
  contentKey,
  describeImageError,
  encodeWithin,
} from "./encode.ts";

/** Sahte kodlayıcı: kaliteye göre boyut; `type` verilmezse istenen tür döner. */
function fakeEncoder(sizeAt: (q: number) => number, type?: string) {
  const asked: number[] = [];
  const encode = (mime: string) => async (q: number) => {
    asked.push(q);
    return new Blob([new Uint8Array(sizeAt(q))], { type: type ?? mime });
  };
  return { asked, encode };
}

describe("biçim seçimi: WebP, olmazsa bucket'ın yedek biçimi", () => {
  it("WebP üretebilen tarayıcıda her bucket WebP", () => {
    for (const bucket of Object.keys(BUCKET_RULES) as (keyof typeof BUCKET_RULES)[])
      expect(chooseFormat(bucket, true)).toBe("webp");
  });

  it("WebP üretemeyen tarayıcıda (Safari) fotoğraf JPEG, logo ve marka PNG (saydamlık)", () => {
    expect(chooseFormat("dishes", false)).toBe("jpeg");
    expect(chooseFormat("packages", false)).toBe("jpeg");
    expect(chooseFormat("landing", false)).toBe("jpeg");
    expect(chooseFormat("brand", false)).toBe("png");
    expect(chooseFormat("firm-logos", false)).toBe("png");
  });

  it("bucket sınırları migration'larla aynı", () => {
    expect(BUCKET_RULES).toEqual({
      dishes: { limit: 1_048_576, fallback: "jpeg" },
      packages: { limit: 1_048_576, fallback: "jpeg" },
      landing: { limit: 2_097_152, fallback: "jpeg" },
      brand: { limit: 1_048_576, fallback: "png" },
      "firm-logos": { limit: 524_288, fallback: "png" },
    });
  });
});

describe("boyut sınırına göre kalite", () => {
  it("hedefler mimari dokümanındaki gibi; küçük görsel #8'in 40 KB sınırının altında", () => {
    expect(TARGET_BYTES).toEqual({ 400: 30_000, 800: 100_000, 1200: 250_000 });
    expect(TARGET_BYTES[400]).toBeLessThanOrEqual(40_000);
    expect([...QUALITIES]).toEqual([...QUALITIES].sort((a, b) => b - a));
  });

  it("hedefe ilk inen (en yüksek) kalite seçilir", async () => {
    const f = fakeEncoder((q) => Math.round(q * 1000));
    const blob = await encodeWithin(f.encode("image/webp"), { mime: "image/webp", target: 700, limit: 5000 });
    expect(blob.size).toBeLessThanOrEqual(700);
    expect(f.asked).toEqual(QUALITIES.filter((q) => q >= 0.7));
  });

  it("hiçbir kalite hedefe inmezse en küçüğü; bucket sınırını aşarsa hata", async () => {
    const f = fakeEncoder((q) => 2000 + Math.round(q * 100));
    const blob = await encodeWithin(f.encode("image/jpeg"), {
      mime: "image/jpeg",
      target: 1000,
      limit: 5000,
    });
    expect(blob.size).toBe(2000 + Math.round(QUALITIES.at(-1)! * 100));
    expect(f.asked).toEqual([...QUALITIES]);
    await expect(
      encodeWithin(f.encode("image/jpeg"), { mime: "image/jpeg", target: 1000, limit: 1500 }),
    ).rejects.toMatchObject({ code: "outputTooLarge" });
  });

  it("PNG kayıpsız: kalite denenmez, tek kodlama", async () => {
    const f = fakeEncoder(() => 3000);
    const blob = await encodeWithin(f.encode("image/png"), { mime: "image/png", target: 1000, limit: 5000 });
    expect(blob.size).toBe(3000);
    expect(f.asked).toHaveLength(1);
  });

  it("tarayıcı istenen türü üretmezse (Safari WebP yerine PNG döner) kodlama hatası", async () => {
    const f = fakeEncoder(() => 100, "image/png");
    await expect(
      encodeWithin(f.encode("image/webp"), { mime: "image/webp", target: 1000, limit: 5000 }),
    ).rejects.toMatchObject({ code: "encode" });
    await expect(
      encodeWithin(async () => null, { mime: "image/webp", target: 1000, limit: 5000 }),
    ).rejects.toBeInstanceOf(ImageError);
  });
});

describe("içerik anahtarı", () => {
  it("SHA-256'nın ilk 32 onaltılık hanesi: aynı içerik aynı, farklı içerik farklı anahtar", async () => {
    const a = await contentKey(new TextEncoder().encode("tabak").buffer);
    const b = await contentKey(new TextEncoder().encode("tabak").buffer);
    const c = await contentKey(new TextEncoder().encode("tabak2").buffer);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    // sha256("abc") = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
    expect(await contentKey(new TextEncoder().encode("abc").buffer)).toBe("ba7816bf8f01cfea414140de5dae2223");
  });
});

describe("kaynak dosya denetimi", () => {
  it("yalnızca görsel; SVG yok (betik taşıyabilir); en fazla 15 MB", () => {
    expect(MAX_SOURCE_BYTES).toBe(15 * 1024 * 1024);
    expect(checkFile({ type: "image/jpeg", size: 5_000_000 })).toBeNull();
    expect(checkFile({ type: "", size: 1000 })).toBeNull(); // türü bilinmiyor: çözümleme karar verir
    expect(checkFile({ type: "application/pdf", size: 1000 })).toBe("notImage");
    expect(checkFile({ type: "image/svg+xml", size: 1000 })).toBe("notImage");
    expect(checkFile({ type: "image/png", size: 16 * 1024 * 1024 })).toBe("fileTooLarge");
  });

  it("hata metni ortak sözlükten, parametreleriyle", () => {
    expect(describeImageError(new ImageError("tooSmall", { size: 500, min: 800 }))).toEqual({
      key: "admin.images.errors.tooSmall",
      params: { size: 500, min: 800 },
    });
    expect(describeImageError(new ImageError("fileTooLarge"))).toEqual({
      key: "admin.images.errors.fileTooLarge",
      params: { max: 15 },
    });
    expect(describeImageError(new Error("ağ"))).toEqual({ key: "admin.images.errors.upload", params: {} });
  });
});
