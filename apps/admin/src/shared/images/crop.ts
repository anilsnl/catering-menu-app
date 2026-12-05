// Kırpma hesabı: kaynak görselde verilen orandaki alan (saf; Vitest ile sınanır).

/** Kırpma: `zoom` ≥ 1; `x`, `y` alanın boşluk içindeki konumu (0 sol/üst, 1 sağ/alt). */
export type Crop = { zoom: number; x: number; y: number };
export const DEFAULT_CROP: Crop = { zoom: 1, x: 0.5, y: 0.5 };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Kaynakta `aspect` (genişlik / yükseklik) oranındaki kırpma alanı, piksel. Yakınlaştırma 1'de
 * sığan en büyük alan; konum aşağı yuvarlanır, alan kaynağın dışına taşmaz.
 */
export function cropRect(width: number, height: number, aspect: number, crop: Crop = DEFAULT_CROP) {
  const wide = width / height > aspect;
  const baseW = wide ? Math.round(height * aspect) : width;
  const baseH = wide ? height : Math.round(width / aspect);
  const zoom = Math.max(1, crop.zoom);
  const sw = Math.min(width, Math.round(baseW / zoom));
  const sh = Math.min(height, Math.round(baseH / zoom));
  return {
    sx: Math.floor((width - sw) * clamp(crop.x, 0, 1)),
    sy: Math.floor((height - sh) * clamp(crop.y, 0, 1)),
    sw,
    sh,
  };
}

/** Çıktı boyutu: genişlik 400/800/1200, yükseklik orana göre. */
export const outputSize = (width: number, aspect: number) => ({
  width,
  height: Math.round(width / aspect),
});
