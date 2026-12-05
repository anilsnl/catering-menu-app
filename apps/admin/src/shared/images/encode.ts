// Görsel kodlama kuralları (#8, #73): biçim seçimi, boyut başına bayt hedefi ve kalite merdiveni,
// içerik anahtarı, kaynak denetimi ve hata kodları. Tarayıcıya bağlı değildir (Vitest ile sınanır);
// canvas tarafı `canvas.ts`.
import type { ImageBucket, ImageFormat, ImageSize } from "@cma/supabase/images";

/** Boyut başına hedef (docs/architecture.md › Görseller): 400 küçük, 800 telefon detayı, 1200 landing/admin. */
export const TARGET_BYTES: Record<ImageSize, number> = { 400: 30_000, 800: 100_000, 1200: 250_000 };

/** Kayıplı biçimde denenecek kaliteler, yüksekten düşüğe: hedefe ilk inen seçilir. */
export const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5, 0.4, 0.3] as const;

/** Kaynak dosya sınırı: tarayıcının belleğinde açılacak; telefon fotoğrafları bunun çok altında. */
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/**
 * Bucket'ların dosya sınırı ve WebP üretilemeyince kullanılacak biçim. Migration'larla aynı tutulur
 * (`image_storage`, `image_jpeg_fallback`): fotoğraf bucket'ları JPEG, logo/marka saydamlık için PNG kabul eder.
 */
export const BUCKET_RULES: Record<ImageBucket, { limit: number; fallback: "jpeg" | "png" }> = {
  dishes: { limit: 1_048_576, fallback: "jpeg" },
  packages: { limit: 1_048_576, fallback: "jpeg" },
  landing: { limit: 2_097_152, fallback: "jpeg" },
  brand: { limit: 1_048_576, fallback: "png" },
  "firm-logos": { limit: 524_288, fallback: "png" },
};

/** WebP her yerde tercih edilir; üretemeyen tarayıcıda (Safari) bucket'ın yedek biçimi. */
export const chooseFormat = (bucket: ImageBucket, webpSupported: boolean): ImageFormat =>
  webpSupported ? "webp" : BUCKET_RULES[bucket].fallback;

export type ImageErrorCode =
  "notImage" | "fileTooLarge" | "tooSmall" | "encode" | "outputTooLarge" | "upload";

export class ImageError extends Error {
  constructor(
    readonly code: ImageErrorCode,
    readonly params: Record<string, number> = {},
  ) {
    super(code);
  }
}

/** Hata → ortak sözlük anahtarı (`admin.images.errors.*`) ve metin parametreleri. */
export function describeImageError(e: unknown): { key: string; params: Record<string, number> } {
  if (!(e instanceof ImageError)) return { key: "admin.images.errors.upload", params: {} };
  const params = e.code === "fileTooLarge" ? { max: MAX_SOURCE_BYTES / 1024 / 1024, ...e.params } : e.params;
  return { key: `admin.images.errors.${e.code}`, params };
}

/** Yalnızca görsel; SVG betik taşıyabilir ve canvas'ta güvenilir boyutlanmaz. Tür boşsa çözümleme karar verir. */
export function checkFile(file: { type: string; size: number }): "notImage" | "fileTooLarge" | null {
  if (file.type && (!file.type.startsWith("image/") || file.type === "image/svg+xml")) return "notImage";
  if (file.size > MAX_SOURCE_BYTES) return "fileTooLarge";
  return null;
}

/**
 * Hedef bayta inene kadar kaliteyi düşürür. Hiçbiri inmezse en küçüğü (bucket sınırını aşmıyorsa).
 * Tarayıcı istenen türü üretmezse (Safari WebP yerine PNG döner) `encode` hatası: biçim önceden
 * `chooseFormat` ile seçildiği için bu yalnızca beklenmedik durumda olur.
 */
export async function encodeWithin(
  encode: (quality: number) => Promise<Blob | null>,
  { mime, target, limit }: { mime: string; target: number; limit: number },
): Promise<Blob> {
  const lossy = mime !== "image/png";
  let best: Blob | null = null;
  for (const q of lossy ? QUALITIES : [1]) {
    const blob = await encode(q);
    if (!blob || blob.type !== mime) throw new ImageError("encode");
    if (blob.size <= target) return blob;
    if (!best || blob.size < best.size) best = blob;
  }
  if (!best || best.size > limit) throw new ImageError("outputTooLarge");
  return best;
}

/** İçeriğin SHA-256 özetinin ilk 32 onaltılık hanesi (128 bit). */
export async function contentKey(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}
