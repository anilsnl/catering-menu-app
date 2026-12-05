import { describe, expect, it } from "vitest";
import { LOGO_ASPECT, contrastRatio, logoAspect, needsBackdrop, relativeLuminance } from "./logo.ts";

/** `w × h` RGBA piksel dizisi; `paint(x, y)` → [r, g, b, a] (boşsa saydam). */
function pixels(w: number, h: number, paint: (x: number, y: number) => readonly number[] | null) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = paint(x, y);
      if (c) data.set(c.length === 4 ? c : [...c, 255], (y * w + x) * 4);
    }
  return data;
}
/** Ortada yatay bir yazı şeridi (logo çizimi), çevresi saydam ya da verilen zemin. */
const wordmark = (ink: readonly number[], ground: readonly number[] | null = null) =>
  pixels(40, 20, (x, y) => (x >= 4 && x < 36 && y >= 7 && y < 13 ? ink : ground));

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
const NAVY = [16, 32, 96];
const ORANGE = [255, 159, 10];
const GRAY = [128, 128, 128];

describe("kontrast (WCAG)", () => {
  it("siyah-beyaz 21:1, aynı renk 1:1", () => {
    expect(contrastRatio(relativeLuminance(BLACK), relativeLuminance(WHITE))).toBeCloseTo(21, 5);
    expect(contrastRatio(relativeLuminance(GRAY), relativeLuminance(GRAY))).toBe(1);
  });
});

describe("logonun gereken zemini (#23)", () => {
  it("saydam zeminde koyu çizim koyu ekranda okunmaz: açık kapsül", () => {
    expect(needsBackdrop(wordmark(BLACK))).toBe("light");
    expect(needsBackdrop(wordmark(NAVY))).toBe("light");
  });

  it("saydam zeminde açık çizim kâğıtta okunmaz: koyu kapsül", () => {
    expect(needsBackdrop(wordmark(WHITE))).toBe("dark");
    // Açık turuncu beyazda 3:1'in altında, koyuda üstünde
    expect(needsBackdrop(wordmark(ORANGE))).toBe("dark");
  });

  it("kendi zemini olan (opak) logo her yerde olduğu gibi gösterilir", () => {
    expect(needsBackdrop(wordmark(BLACK, WHITE))).toBeNull();
    expect(needsBackdrop(wordmark(WHITE, NAVY))).toBeNull();
  });

  it("iki zeminde de okunan orta tonlu çizime kapsül gerekmez", () => {
    // Orta mavi: siyaha ve beyaza karşı ≥ 3:1
    expect(needsBackdrop(wordmark([40, 110, 220]))).toBeNull();
  });

  it("çok renkli logoda çizimin çoğunluğu belirler; yarı saydam kenarlar sayılmaz", () => {
    const mostlyDark = pixels(40, 20, (x, y) =>
      y < 6 || y >= 14 ? null : x < 30 ? BLACK : x < 34 ? [...WHITE, 60] : WHITE,
    );
    expect(needsBackdrop(mostlyDark)).toBe("light");
  });

  it("hiç çizimi olmayan (tamamen saydam) görsel kapsülsüz", () => {
    expect(needsBackdrop(pixels(10, 10, () => null))).toBeNull();
  });

  it("ince vurgular tolere edilir: çizimin en çok %20'si zayıf olabilir", () => {
    const accent = pixels(40, 20, (x, y) => (y < 7 || y >= 13 ? null : x < 34 ? WHITE : ORANGE));
    expect(needsBackdrop(accent)).toBe("dark");
    const thin = pixels(40, 20, (x, y) => (y < 7 || y >= 13 ? null : x < 36 ? ORANGE : BLACK));
    expect(needsBackdrop(thin)).toBe("dark");
  });

  it("siyah + beyaz yarı yarıya: daha çok okunduğu zemin; eşitse açık kapsül (çalışanın koyu ekranı önce)", () => {
    const split = (whiteFrom: number) =>
      pixels(40, 20, (x, y) => (y < 7 || y >= 13 ? null : x < whiteFrom ? BLACK : WHITE));
    expect(needsBackdrop(split(20))).toBe("light");
    expect(needsBackdrop(split(14))).toBe("dark");
    expect(needsBackdrop(split(26))).toBe("light");
  });
});

describe("logo oranı", () => {
  it("kare seçilirse 1", () => {
    expect(logoAspect(1000, 250, "square")).toBe(1);
  });
  it("serbest oran kaynağın oranıdır, makul aralığa sıkıştırılır", () => {
    expect(logoAspect(1000, 250, "free")).toBe(4);
    expect(logoAspect(600, 400, "free")).toBe(1.5);
    expect(logoAspect(2000, 100, "free")).toBe(LOGO_ASPECT.max);
    expect(logoAspect(100, 900, "free")).toBe(LOGO_ASPECT.min);
  });
});
