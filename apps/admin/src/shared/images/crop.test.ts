// Kırpma hesabı (#73): yemek fotoğrafının kare kırpması (#12) ve paket kapağının 4:3 ortadan
// kırpması (#13) aynı fonksiyonda; testler iki ekranın eski testlerinden birleştirildi.
import { describe, expect, it } from "vitest";
import { DEFAULT_CROP, cropRect, outputSize } from "./crop.ts";

describe("kare kırpma (yemek fotoğrafı)", () => {
  it("varsayılan: ortadan en büyük kare", () => {
    expect(cropRect(1600, 1200, 1, DEFAULT_CROP)).toEqual({ sx: 200, sy: 0, sw: 1200, sh: 1200 });
    expect(cropRect(1000, 1500, 1, DEFAULT_CROP)).toEqual({ sx: 0, sy: 250, sw: 1000, sh: 1000 });
  });

  it("yakınlaştırma kareyi küçültür, konum boşluk içinde kalır", () => {
    expect(cropRect(1600, 1200, 1, { zoom: 2, x: 0, y: 1 })).toEqual({ sx: 0, sy: 600, sw: 600, sh: 600 });
    expect(cropRect(1600, 1200, 1, { zoom: 2, x: 5, y: -1 })).toEqual({ sx: 1000, sy: 0, sw: 600, sh: 600 });
  });

  it("1'den küçük yakınlaştırma 1 sayılır (alan kaynağı aşmaz)", () => {
    expect(cropRect(1600, 1200, 1, { zoom: 0.5, x: 0.5, y: 0.5 })).toEqual({
      sx: 200,
      sy: 0,
      sw: 1200,
      sh: 1200,
    });
  });
});

describe("4:3 kırpma (paket kapağı)", () => {
  it("geniş görsel 4:3'e yanlardan kırpılır", () => {
    expect(cropRect(2000, 1000, 4 / 3)).toEqual({ sx: 333, sy: 0, sw: 1333, sh: 1000 });
  });

  it("uzun görsel 4:3'e üstten ve alttan kırpılır", () => {
    expect(cropRect(900, 1600, 4 / 3)).toEqual({ sx: 0, sy: 462, sw: 900, sh: 675 });
  });

  it("16:9 (landing) ve kaynakla aynı oran: kırpma yok", () => {
    expect(cropRect(1920, 1080, 16 / 9)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
    expect(cropRect(1600, 1200, 4 / 3)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 1200 });
  });

  it("kırpma alanı her zaman kaynağın içinde", () => {
    for (const [w, h] of [
      [2000, 1000],
      [901, 1603],
      [1201, 799],
    ] as const) {
      for (const aspect of [1, 4 / 3, 16 / 9]) {
        for (const crop of [DEFAULT_CROP, { zoom: 1.7, x: 1, y: 1 }, { zoom: 3, x: 0, y: 0 }]) {
          const r = cropRect(w, h, aspect, crop);
          expect(r.sx).toBeGreaterThanOrEqual(0);
          expect(r.sy).toBeGreaterThanOrEqual(0);
          expect(r.sx + r.sw).toBeLessThanOrEqual(w);
          expect(r.sy + r.sh).toBeLessThanOrEqual(h);
        }
      }
    }
  });
});

describe("çıktı boyutu", () => {
  it("400/800/1200 genişlik; yükseklik orana göre", () => {
    expect([400, 800, 1200].map((w) => outputSize(w, 4 / 3))).toEqual([
      { width: 400, height: 300 },
      { width: 800, height: 600 },
      { width: 1200, height: 900 },
    ]);
    expect(outputSize(800, 1)).toEqual({ width: 800, height: 800 });
    expect(outputSize(1200, 16 / 9)).toEqual({ width: 1200, height: 675 });
  });
});
