import { describe, expect, it } from "vitest";
import { MAX_BYTES, centerCrop, checkSource, contentKey, outputSize } from "./image.ts";

describe("kapak görseli hazırlığı", () => {
  it("geniş görsel 4:3'e yanlardan kırpılır", () => {
    expect(centerCrop(2000, 1000)).toEqual({ sx: 333, sy: 0, sw: 1333, sh: 1000 });
  });

  it("uzun görsel 4:3'e üstten ve alttan kırpılır", () => {
    expect(centerCrop(900, 1600)).toEqual({ sx: 0, sy: 462, sw: 900, sh: 675 });
  });

  it("çıktı boyutları 400/800/1200 genişlik, 4:3", () => {
    expect([400, 800, 1200].map((w) => outputSize(w))).toEqual([
      { width: 400, height: 300 },
      { width: 800, height: 600 },
      { width: 1200, height: 900 },
    ]);
  });

  it("boyut sınırları mimari dokümanındaki gibi", () => {
    expect(MAX_BYTES).toEqual({ 400: 30_000, 800: 100_000, 1200: 250_000 });
  });

  it("anahtar içeriğin SHA-256 özeti: aynı içerik aynı, farklı içerik farklı anahtar", async () => {
    const a = await contentKey(new TextEncoder().encode("tabak").buffer);
    const b = await contentKey(new TextEncoder().encode("tabak").buffer);
    const c = await contentKey(new TextEncoder().encode("tabak2").buffer);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("yalnızca görsel dosyası ve en fazla 15 MB", () => {
    expect(checkSource({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkSource({ type: "application/pdf", size: 1000 })).toBe("notImage");
    expect(checkSource({ type: "image/svg+xml", size: 1000 })).toBe("notImage");
    expect(checkSource({ type: "image/png", size: 16 * 1024 * 1024 })).toBe("tooLarge");
  });
});
