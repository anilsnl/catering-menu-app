// Kapak görseli: tarayıcıda kırpma, canvas ile WebP'ye çevirme ve Storage'a yükleme.
// Anahtar kaynak dosyanın içerik özetidir: içerik değişirse anahtar da değişir, bu yüzden
// `Cache-Control: immutable` güvenlidir (docs/architecture.md › Görseller).
import { IMAGE_SIZES, type ImageSize } from "@cma/supabase/images";

/** Boyut başına üst sınır (bayt): 400 küçük, 800 telefon detayı, 1200 landing/admin. */
export const MAX_BYTES: Record<ImageSize, number> = { 400: 30_000, 800: 100_000, 1200: 250_000 };
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const ASPECT = 4 / 3;
const QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];

export type ImageErrorKey = "notImage" | "tooLarge" | "encode" | "upload";

export class CoverImageError extends Error {
  constructor(readonly key: ImageErrorKey) {
    super(key);
  }
}

/** SVG betik taşıyabilir ve canvas'ta güvenilir boyutlanmaz: kabul edilmez. */
export function checkSource(file: { type: string; size: number }): ImageErrorKey | null {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return "notImage";
  if (file.size > MAX_SOURCE_BYTES) return "tooLarge";
  return null;
}

/** Ortadan 4:3 kırpma alanı. */
export function centerCrop(width: number, height: number) {
  if (width / height > ASPECT) {
    const sw = Math.round(height * ASPECT);
    return { sx: Math.floor((width - sw) / 2), sy: 0, sw, sh: height };
  }
  const sh = Math.round(width / ASPECT);
  return { sx: 0, sy: Math.floor((height - sh) / 2), sw: width, sh };
}

export const outputSize = (width: number) => ({ width, height: Math.round(width / ASPECT) });

/** İçeriğin SHA-256 özetinin ilk 32 onaltılık hanesi (128 bit). */
export async function contentKey(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

/** Bitmap'i 4:3 kırpıp verilen genişlikte WebP'ye çevirir; sınıra inene kadar kaliteyi düşürür. */
export async function encode(bitmap: ImageBitmap, size: ImageSize): Promise<Blob> {
  const { width, height } = outputSize(size);
  const { sx, sy, sw, sh } = centerCrop(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new CoverImageError("encode");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
  let last: Blob | null = null;
  for (const q of QUALITIES) {
    last = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", q));
    // WebP üretemeyen tarayıcı (ör. Safari) PNG döner: bucket yalnızca WebP kabul eder
    if (!last || last.type !== "image/webp") throw new CoverImageError("encode");
    if (last.size <= MAX_BYTES[size]) return last;
  }
  if (!last) throw new CoverImageError("encode");
  return last;
}

/** Dosyayı doğrular, içerik anahtarını hesaplar ve üç boyutta WebP üretir. */
export async function prepareCover(
  file: File,
): Promise<{ key: string; files: { size: ImageSize; blob: Blob }[] }> {
  const invalid = checkSource(file);
  if (invalid) throw new CoverImageError(invalid);
  const key = await contentKey(await file.arrayBuffer());
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new CoverImageError("notImage");
  }
  try {
    const blobs = await Promise.all(IMAGE_SIZES.map((s) => encode(bitmap, s)));
    return { key, files: IMAGE_SIZES.map((size, i) => ({ size, blob: blobs[i] as Blob })) };
  } finally {
    bitmap.close();
  }
}
