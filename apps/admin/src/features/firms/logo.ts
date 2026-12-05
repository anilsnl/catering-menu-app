// Firma logosunun saf mantığı (#23): oran ve okunması için gereken zemin. Tarayıcıya bağlı değildir
// (Vitest: logo.test.ts); pikseller FirmLogo.tsx'te küçük bir tuvalden okunur.
import type { LogoBackdrop } from "@cma/supabase/images";

/** Serbest oranın sınırları: çok uzun ya da çok dar logo rozette okunmaz, ortadan kırpılır. */
export const LOGO_ASPECT = { min: 1 / 2, max: 4 } as const;
export type LogoShape = "free" | "square";

/** Kaydedilecek oran: kare ya da kaynağın kendi oranı (sınırlar içinde). */
export function logoAspect(width: number, height: number, shape: LogoShape): number {
  if (shape === "square") return 1;
  return Math.min(LOGO_ASPECT.max, Math.max(LOGO_ASPECT.min, width / height));
}

/** WCAG göreli parlaklık; kanal 0–255. */
export function relativeLuminance([r = 0, g = 0, b = 0]: readonly number[]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Karşılaştırılan zeminler: menünün koyu camı (palette-gray-6) ve afişin kâğıdı (beyaz). */
const DARK = relativeLuminance([28, 28, 30]);
const LIGHT = relativeLuminance([255, 255, 255]);
/** WCAG 1.4.11: grafik öğe ≥ 3:1. */
const MIN_CONTRAST = 3;
/** Pikselin bu kadarı opaksa logonun kendi zemini vardır. */
const OWN_GROUND = 0.9;
/** Çizimin en çok bu kadarı zayıf kalabilir (ince vurgular, kenar yumuşatma). */
const TOLERANCE = 0.2;

/**
 * Logonun okunması için gereken zemin (`@cma/supabase/images › LogoBackdrop`):
 * - kendi zemini olan (opak) ya da iki zeminde de okunan logo → `null` (olduğu gibi)
 * - koyu zeminde okunmayan (saydam, koyu çizim) → `"light"`: koyu ekranda açık kapsül
 * - açık zeminde okunmayan (saydam, açık çizim) → `"dark"`: kâğıtta koyu kapsül
 * İkisinde de zayıfsa daha çok okunduğu zemin; eşitse `"light"` (çalışanın koyu ekranı önce gelir).
 */
export function needsBackdrop(rgba: ArrayLike<number>): LogoBackdrop {
  const total = Math.floor(rgba.length / 4);
  let opaque = 0;
  let ink = 0;
  let badDark = 0;
  let badLight = 0;
  for (let i = 0; i < total; i++) {
    const a = rgba[i * 4 + 3] ?? 0;
    if (a >= 230) opaque++;
    if (a < 128) continue;
    ink++;
    const l = relativeLuminance([rgba[i * 4] ?? 0, rgba[i * 4 + 1] ?? 0, rgba[i * 4 + 2] ?? 0]);
    if (contrastRatio(l, DARK) < MIN_CONTRAST) badDark++;
    if (contrastRatio(l, LIGHT) < MIN_CONTRAST) badLight++;
  }
  if (!ink || opaque >= total * OWN_GROUND) return null;
  const onDark = badDark / ink <= TOLERANCE;
  const onLight = badLight / ink <= TOLERANCE;
  if (onDark && onLight) return null;
  if (onDark) return "dark";
  if (onLight) return "light";
  return badDark >= badLight ? "light" : "dark";
}
