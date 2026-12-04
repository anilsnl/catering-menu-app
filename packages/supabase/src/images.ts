// Storage görsel adresleri (#8): anahtar bir klasördür, içinde {400,800,1200}.webp boyutları.

export type ImageBucket = "dishes" | "packages" | "landing" | "brand" | "firm-logos";
export const IMAGE_SIZES = [400, 800, 1200] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

/** Herkese açık bucket'taki görselin adresi (Smart CDN, immutable önbellek). */
export function imageUrl(
  supabaseUrl: string,
  bucket: ImageBucket,
  key: string,
  size: ImageSize = 400,
): string {
  if (!/^[A-Za-z0-9_/-]+$/.test(key) || key.includes(".."))
    throw new Error(`Geçersiz görsel anahtarı: ${key}`);
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/${key}/${size}.webp`;
}

/** `srcset` değeri: tarayıcı ekrana uygun boyutu seçer. */
export function imageSrcSet(supabaseUrl: string, bucket: ImageBucket, key: string): string {
  return IMAGE_SIZES.map((s) => `${imageUrl(supabaseUrl, bucket, key, s)} ${s}w`).join(", ");
}
