// Storage görsel adresleri (#8): anahtar bir klasördür, içinde {400,800,1200}.<uzantı> boyutları.
//
// Biçim anahtarın sonundan okunur (#73), kolonlar yalnızca anahtarı tutar:
//   <hash>      → WebP (varsayılan; eski anahtarlar da böyle)
//   <hash>-jpg  → JPEG (WebP üretemeyen tarayıcı, ör. Safari; fotoğraf bucket'ları)
//   <hash>-png  → PNG  (aynı durumda saydamlık gereken bucket'lar: logo, marka)
// Yükleme kodu burada değil (admin: `apps/admin/src/shared/images`); menü yalnızca adres üretir.

export type ImageBucket = "dishes" | "packages" | "landing" | "brand" | "firm-logos";
export const IMAGE_SIZES = [400, 800, 1200] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];
export type ImageFormat = "webp" | "jpeg" | "png";

export const IMAGE_MIME: Record<ImageFormat, string> = {
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
};
const EXT: Record<ImageFormat, string> = { webp: "webp", jpeg: "jpg", png: "png" };
const SUFFIX: Record<ImageFormat, string> = { webp: "", jpeg: "-jpg", png: "-png" };

/** İçerik kimliğinden (ör. `<firma>/<hash>`) anahtar: biçim WebP değilse son eke yazılır. */
export const imageKey = (id: string, format: ImageFormat): string => id + SUFFIX[format];

/** Anahtarın biçimi: `-jpg` → JPEG, `-png` → PNG, aksi halde WebP. */
export function imageFormat(key: string): ImageFormat {
  if (key.endsWith(SUFFIX.jpeg)) return "jpeg";
  if (key.endsWith(SUFFIX.png)) return "png";
  return "webp";
}

/** Klasör içindeki dosya adı: `400.webp`, `1200.jpg`. */
export const imageFileName = (size: ImageSize, format: ImageFormat): string => `${size}.${EXT[format]}`;

/** Herkese açık bucket'taki görselin adresi (Smart CDN, immutable önbellek). */
export function imageUrl(
  supabaseUrl: string,
  bucket: ImageBucket,
  key: string,
  size: ImageSize = 400,
): string {
  if (!/^[A-Za-z0-9_/-]+$/.test(key) || key.includes(".."))
    throw new Error(`Geçersiz görsel anahtarı: ${key}`);
  const file = imageFileName(size, imageFormat(key));
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/${key}/${file}`;
}

/** `srcset` değeri: tarayıcı ekrana uygun boyutu seçer. */
export function imageSrcSet(supabaseUrl: string, bucket: ImageBucket, key: string): string {
  return IMAGE_SIZES.map((s) => `${imageUrl(supabaseUrl, bucket, key, s)} ${s}w`).join(", ");
}
