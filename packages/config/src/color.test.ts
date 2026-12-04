import { describe, expect, it } from "vitest";
import {
  accentCss,
  accentGraphic,
  accentText,
  contrastRatio,
  mixWithWhite,
  textOn,
  TEXT_SURFACE_REF,
} from "./color.ts";

describe("renk", () => {
  it("WCAG kontrast oranı", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("textOn siyah ya da beyazdan kontrastı yüksek olanı seçer", () => {
    expect(textOn("#FFFFFF")).toBe("#000000");
    expect(textOn("#000080")).toBe("#FFFFFF");
    expect(textOn("#ff9f0a")).toBe("#000000");
  });

  it("mixWithWhite", () => {
    expect(mixWithWhite("#000000", 0.5)).toBe("#808080");
    expect(mixWithWhite("#FF9F0A", 0)).toBe("#FF9F0A");
  });

  it("accentText koyu yüzeyde en az 4.5:1 olan, vurguya en yakın tonu verir", () => {
    // Varsayılan turuncu: tasarımdaki #FFB340'a yakın
    expect(accentText("#FF9F0A")).toBe("#FFB747");
    for (const a of ["#000080", "#1E3A8A", "#7A1F1F", "#30D158", "#FFFFFF", "#000000"]) {
      expect(contrastRatio(accentText(a), TEXT_SURFACE_REF), a).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("accentGraphic (halka, çubuk, odak halkası) koyu yüzeyde en az 3:1; yeterliyse vurgunun kendisi", () => {
    expect(accentGraphic("#FF9F0A")).toBe("#FF9F0A");
    for (const a of ["#000080", "#1E3A8A", "#7A1F1F", "#000000"]) {
      expect(contrastRatio(accentGraphic(a), TEXT_SURFACE_REF), a).toBeGreaterThanOrEqual(3);
    }
  });

  it("accentCss tüm vurgu değişkenlerini yazar", () => {
    expect(accentCss("#FF9F0A")).toBe(
      "html:root{--accent:#FF9F0A;--on-accent:#000000;--accent-text:#FFB747;--accent-graphic:#FF9F0A}",
    );
  });
});
