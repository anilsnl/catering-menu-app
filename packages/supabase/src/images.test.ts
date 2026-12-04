import { describe, expect, it } from "vitest";
import { imageSrcSet, imageUrl } from "./images";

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
  });
});
