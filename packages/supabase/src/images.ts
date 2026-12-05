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

/**
 * Firma logosunun okunması için gereken zemin (#23). Yüklemede piksellerden hesaplanır ve biçim gibi
 * anahtara yazılır (içeriğin özelliği; kolon, RLS, `set_firm_logo` değişmez), biçim ekinden önce:
 *   `<firma>/<hash>[-png]`        → her zeminde okunur ya da kendi zemini var (ek yok)
 *   `<firma>/<hash>_light[-png]`  → koyu zeminde okunmaz (koyu çizim, saydam): koyu ekranda açık kapsülde
 *   `<firma>/<hash>_dark[-png]`   → açık zeminde okunmaz (açık çizim, saydam): kâğıtta koyu kapsülde
 */
export type LogoBackdrop = "light" | "dark" | null;
const BACKDROP = /_(light|dark)(?=(-jpg|-png)?$)/;

/** Anahtara zemin eki yazar (varsa değiştirir, `null` kaldırır). */
export function withLogoBackdrop(key: string, backdrop: LogoBackdrop): string {
  const bare = key.replace(BACKDROP, "");
  if (!backdrop) return bare;
  const format = imageFormat(bare);
  const id = bare.slice(0, bare.length - SUFFIX[format].length);
  return `${id}_${backdrop}${SUFFIX[format]}`;
}

/** Anahtardaki zemin eki (yalnızca son parçada). */
export function logoBackdrop(key: string): LogoBackdrop {
  const last = key.slice(key.lastIndexOf("/") + 1);
  return (BACKDROP.exec(last)?.[1] as "light" | "dark" | undefined) ?? null;
}

/** Anahtarın biçimi: `-jpg` → JPEG, `-png` → PNG, aksi halde WebP. */
export function imageFormat(key: string): ImageFormat {
  if (key.endsWith(SUFFIX.jpeg)) return "jpeg";
  if (key.endsWith(SUFFIX.png)) return "png";
  return "webp";
}

/** Klasör içindeki dosya adı: `400.webp`, `1200.jpg`. */
export const imageFileName = (size: ImageSize, format: ImageFormat): string => `${size}.${EXT[format]}`;

/**
 * Whether `key` is a valid image key: a folder name of `[A-Za-z0-9_/-]` that cannot leave the bucket.
 * The database does not constrain the image columns yet, so a row can hold anything.
 */
export function isImageKey(key: string): boolean {
  return /^[A-Za-z0-9_/-]+$/.test(key) && !key.includes("..");
}

/** Herkese açık bucket'taki görselin adresi (Smart CDN, immutable önbellek). */
export function imageUrl(
  supabaseUrl: string,
  bucket: ImageBucket,
  key: string,
  size: ImageSize = 400,
): string {
  if (!isImageKey(key)) throw new Error(`Invalid image key: ${key}`);
  const file = imageFileName(size, imageFormat(key));
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/${key}/${file}`;
}

/** `srcset` değeri: tarayıcı ekrana uygun boyutu seçer. */
export function imageSrcSet(supabaseUrl: string, bucket: ImageBucket, key: string): string {
  return IMAGE_SIZES.map((s) => `${imageUrl(supabaseUrl, bucket, key, s)} ${s}w`).join(", ");
}

/** `<img>` attributes for a stored image; empty when there is nothing (valid) to show. */
export type ImageProps = { src?: string; srcSet?: string; sizes?: string };

export type ImagePropsOptions = {
  /** Width of the `src` fallback. Default 400. */
  size?: ImageSize;
  /** The `sizes` attribute. When given, `srcSet` is added too (width descriptors need `sizes`). */
  sizes?: string;
};

/**
 * Render-safe image attributes: never throws. A missing or invalid key (a bad row, manual SQL) yields `{}`, so
 * the caller shows its placeholder instead of crashing the page. Use this, not `imageUrl`, while rendering.
 */
export function safeImageProps(
  supabaseUrl: string,
  bucket: ImageBucket,
  key: string | null | undefined,
  { size = 400, sizes }: ImagePropsOptions = {},
): ImageProps {
  if (!key || !isImageKey(key)) return {};
  const src = imageUrl(supabaseUrl, bucket, key, size);
  return sizes === undefined ? { src } : { src, srcSet: imageSrcSet(supabaseUrl, bucket, key), sizes };
}
