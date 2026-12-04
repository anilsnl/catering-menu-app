// Yemek fotoğrafı: tarayıcıda kare kırpılır, WebP'ye çevrilir ve üç boyutta hazırlanır
// (docs/architecture.md › Görseller). Yeni bağımlılık yok: createImageBitmap + canvas.
import { IMAGE_SIZES, type ImageSize } from "@cma/supabase/images";
import { cropRect, toHex, type Crop } from "./logic.ts";

/** Kısa kenar en az bu kadar olmalı (panel yardım metniyle aynı). */
export const MIN_SOURCE_PX = 800;

/** Boyut başına hedef (architecture.md); kalite bu sınıra inene kadar düşürülür. */
const TARGET_BYTES: Record<ImageSize, number> = { 400: 30_000, 800: 100_000, 1200: 250_000 };
/** `dishes` bucket'ının dosya sınırı (image_storage migration'ı). */
const BUCKET_LIMIT = 1_048_576;
const QUALITIES = [0.85, 0.78, 0.7, 0.6, 0.5, 0.4];

export type ImageErrorCode = "unreadable" | "tooSmall" | "webpUnsupported" | "tooLarge";
export class ImageError extends Error {
  constructor(
    readonly code: ImageErrorCode,
    readonly size?: number,
  ) {
    super(code);
  }
}

export type SourceImage = { bitmap: ImageBitmap; width: number; height: number };

/** Dosyayı açar (EXIF yönü uygulanır) ve boyutu denetler. */
export async function readSource(file: File): Promise<SourceImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("unreadable");
  }
  const { width, height } = bitmap;
  if (Math.min(width, height) < MIN_SOURCE_PX) {
    bitmap.close();
    throw new ImageError("tooSmall", Math.min(width, height));
  }
  return { bitmap, width, height };
}

/** Kırpılmış kareyi verilen tuvale çizer (önizleme ve dışa aktarım aynı kodu kullanır). */
export function drawCrop(canvas: HTMLCanvasElement, src: SourceImage, crop: Crop, size: number) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const { sx, sy, side } = cropRect(src.width, src.height, crop);
  ctx.drawImage(src.bitmap, sx, sy, side, side, 0, 0, size, size);
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));

async function encodeWebp(canvas: HTMLCanvasElement, target: number): Promise<Blob> {
  let last: Blob | null = null;
  for (const q of QUALITIES) {
    const blob = await toBlob(canvas, q);
    // WebP kodlayamayan tarayıcı PNG döndürür
    if (!blob || blob.type !== "image/webp") throw new ImageError("webpUnsupported");
    last = blob;
    if (blob.size <= target) return blob;
  }
  if (!last || last.size > BUCKET_LIMIT) throw new ImageError("tooLarge");
  return last;
}

export type ImageSet = { key: string; files: { size: ImageSize; bytes: ArrayBuffer }[] };

/** Üç boyutu üretir; anahtar en büyük boyutun içerik hash'idir (SHA-256, ilk 32 hane). */
export async function buildImageSet(src: SourceImage, crop: Crop): Promise<ImageSet> {
  const canvas = document.createElement("canvas");
  const files: ImageSet["files"] = [];
  for (const size of [...IMAGE_SIZES].sort((a, b) => b - a)) {
    drawCrop(canvas, src, crop, size);
    const blob = await encodeWebp(canvas, TARGET_BYTES[size]);
    files.push({ size, bytes: await blob.arrayBuffer() });
  }
  const largest = files[0]!.bytes;
  const key = toHex(await crypto.subtle.digest("SHA-256", largest)).slice(0, 32);
  return { key, files };
}
