// Renk hesapları (WCAG 2.x). Saf modül: Node ve tarayıcıda çalışır; @cma/ui de kullanır.

/** `#RRGGBB` ya da `#RGB`. */
export type Hex = string;

function channels(hex: Hex): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Geçersiz renk: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: readonly number[]): Hex {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** Bağıl parlaklık (0–1). */
export function luminance(hex: Hex): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG kontrast oranı (1–21). */
export function contrastRatio(a: Hex, b: Hex): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Zemin üstünde siyah ya da beyazdan kontrastı yüksek olanı. */
export function textOn(bg: Hex): "#000000" | "#FFFFFF" {
  return contrastRatio("#000000", bg) >= contrastRatio("#FFFFFF", bg) ? "#000000" : "#FFFFFF";
}

/** Rengi `t` oranında beyaza karıştırır (0 = aynı, 1 = beyaz). */
export function mixWithWhite(hex: Hex, t: number): Hex {
  return toHex(channels(hex).map((c) => c + (255 - c) * t));
}

/**
 * Vurgu renkli metnin okunması gereken en açık koyu yüzey: cam kart ve vurgu tonlu kapsüller
 * bundan koyudur. `accentText` buna karşı 4.5:1 sağlar.
 */
export const TEXT_SURFACE_REF: Hex = "#3A3A3C";

/**
 * Koyu yüzeyde vurgu renginde metin (`--accent-text`). Tasarım dilindeki gibi vurgu %25 açılır;
 * yetmezse 4.5:1 sağlanana kadar beyaza yaklaştırılır.
 */
export function accentText(accent: Hex): Hex {
  for (let t = 0.25; t < 1; t += 0.05) {
    const c = mixWithWhite(accent, t);
    if (contrastRatio(c, TEXT_SURFACE_REF) >= 4.5) return c;
  }
  return "#FFFFFF";
}

/**
 * Koyu yüzeyde vurgu renkli grafik öğe (halka, çubuk, odak halkası; `--accent-graphic`).
 * WCAG 1.4.11: en az 3:1. Yeterliyse vurgunun kendisi, değilse beyaza yaklaştırılır.
 */
export function accentGraphic(accent: Hex): Hex {
  for (let t = 0; t < 1; t += 0.05) {
    const c = mixWithWhite(accent, t);
    if (contrastRatio(c, TEXT_SURFACE_REF) >= 3) return c;
  }
  return "#FFFFFF";
}

/** Tenant vurgu rengi için tema değişkenleri; diğer vurgu tonları `tokens.css`'te bunlardan türetilir. */
export function accentCss(accent: Hex): string {
  return `html:root{--accent:${accent};--on-accent:${textOn(accent)};--accent-text:${accentText(accent)};--accent-graphic:${accentGraphic(accent)}}`;
}
