// Tarayıcıda görsel hazırlığı (#8, #73): dosyayı aç, kırp, 400/800/1200 boyutlarında kodla.
// Yeni bağımlılık yok: createImageBitmap + canvas. WebP üretemeyen tarayıcıda (Safari) bucket'ın
// yedek biçimi (JPEG ya da PNG) kullanılır; biçim anahtara yazılır (`@cma/supabase/images`).
import {
  IMAGE_MIME,
  IMAGE_SIZES,
  imageKey,
  type ImageBucket,
  type ImageFormat,
  type ImageSize,
} from "@cma/supabase/images";
import { DEFAULT_CROP, cropRect, outputSize, type Crop } from "./crop.ts";
import {
  BUCKET_RULES,
  ImageError,
  TARGET_BYTES,
  checkFile,
  chooseFormat,
  contentKey,
  encodeWithin,
} from "./encode.ts";

export type SourceImage = { bitmap: ImageBitmap; width: number; height: number };

/** Dosyayı açar (EXIF yönü uygulanır) ve denetler. `minSide`: kısa kenar en az bu kadar olmalı. */
export async function readImage(
  file: File,
  { minSide = 0 }: { minSide?: number } = {},
): Promise<SourceImage> {
  const invalid = checkFile(file);
  if (invalid) throw new ImageError(invalid);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("notImage");
  }
  const { width, height } = bitmap;
  if (Math.min(width, height) < minSide) {
    bitmap.close();
    throw new ImageError("tooSmall", { size: Math.min(width, height), min: minSide });
  }
  return { bitmap, width, height };
}

/**
 * Kırpılmış alanı verilen tuvale çizer; önizleme ve dışa aktarım aynı kodu kullanır.
 * `opaque`: saydam pikseller beyaza (JPEG saydamlık taşımaz, aksi halde siyah olur).
 */
export function drawCrop(
  canvas: HTMLCanvasElement,
  src: SourceImage,
  {
    aspect,
    crop = DEFAULT_CROP,
    width,
    opaque = false,
  }: { aspect: number; crop?: Crop; width: number; opaque?: boolean },
) {
  const size = outputSize(width, aspect);
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageError("encode");
  if (opaque) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, size.width, size.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const { sx, sy, sw, sh } = cropRect(src.width, src.height, aspect, crop);
  ctx.drawImage(src.bitmap, sx, sy, sw, sh, 0, 0, size.width, size.height);
}

const toBlob = (canvas: HTMLCanvasElement, mime: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

let webp: Promise<boolean> | undefined;

/** Tarayıcı canvas'tan WebP üretebiliyor mu? Üretemeyen PNG döner (Safari). Bir kez denenir. */
export function canEncodeWebp(): Promise<boolean> {
  webp ??= (() => {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    return toBlob(c, "image/webp", 0.8).then((b) => b?.type === "image/webp");
  })();
  return webp;
}

export type PrepareOptions = {
  bucket: ImageBucket;
  /** Genişlik / yükseklik: 1 kare (yemek, logo), 4/3 paket kapağı, 16/9 landing. */
  aspect: number;
  /** Kullanıcının kırpması; yoksa ortadan en büyük alan. */
  crop?: Crop;
  /** Anahtarın önündeki klasör, ör. firma logosunda firma kimliği (`<firma>/<hash>`). */
  folder?: string;
  /** Varsayılan 400/800/1200; logo gibi tek boyut yetenler için daraltılabilir. */
  sizes?: readonly ImageSize[];
};

export type PreparedImage = {
  bucket: ImageBucket;
  /** Kolona yazılacak anahtar: `[<klasör>/]<hash>[-jpg|-png]` */
  key: string;
  format: ImageFormat;
  /** Büyükten küçüğe */
  files: { size: ImageSize; blob: Blob }[];
};

/** Boyutları üretir; anahtar en büyük boyutun içerik özetidir (kırpma ve biçim dahil). */
export async function prepareImage(src: SourceImage, opts: PrepareOptions): Promise<PreparedImage> {
  const { bucket, aspect, crop, folder, sizes = IMAGE_SIZES } = opts;
  const format = chooseFormat(bucket, await canEncodeWebp());
  const mime = IMAGE_MIME[format];
  const canvas = document.createElement("canvas");
  const files: PreparedImage["files"] = [];
  for (const size of [...sizes].sort((a, b) => b - a)) {
    drawCrop(canvas, src, { aspect, crop, width: size, opaque: format === "jpeg" });
    const blob = await encodeWithin((q) => toBlob(canvas, mime, q), {
      mime,
      target: TARGET_BYTES[size],
      limit: BUCKET_RULES[bucket].limit,
    });
    files.push({ size, blob });
  }
  if (!files[0]) throw new ImageError("encode");
  const hash = await contentKey(await files[0].blob.arrayBuffer());
  return { bucket, key: imageKey(folder ? `${folder}/${hash}` : hash, format), format, files };
}
