// Storage'a yükleme (#8, #73). Yetki RLS'de: yalnızca catering admin; firma yetkilisi yalnızca
// `firm-logos/<kendi firması>/...` (image_storage migration'ı).
import { IMAGE_MIME, imageFileName } from "@cma/supabase/images";
import { supabase } from "../../supabase.ts";
import type { PreparedImage } from "./canvas.ts";
import { ImageError } from "./encode.ts";

/**
 * Anahtar içerik özeti olduğu için dosya hiç değişmez: bir yıl, yeniden doğrulamasız.
 * Gövde ham bayt (Blob değil) gönderilir: Storage bu yolda `cache-control` başlığını olduğu gibi
 * saklar ve sunar. Blob/FormData yolunda yalnızca `max-age=<sn>` yazılabilir (docs/architecture.md › Görseller).
 */
export const CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * Boyutları `<bucket>/<anahtar>/<boyut>.<uzantı>` olarak yükler, anahtarı döner. İçerik aynıysa
 * anahtar da aynıdır; üzerine yazmak (upsert) zararsızdır.
 */
export async function uploadImage(img: PreparedImage): Promise<string> {
  const bucket = supabase.storage.from(img.bucket);
  const results = await Promise.all(
    img.files.map(async ({ size, blob }) =>
      bucket.upload(`${img.key}/${imageFileName(size, img.format)}`, await blob.arrayBuffer(), {
        contentType: IMAGE_MIME[img.format],
        cacheControl: "31536000",
        upsert: true,
        headers: { "cache-control": CACHE_CONTROL },
      }),
    ),
  );
  if (results.some((r) => r.error)) throw new ImageError("upload");
  return img.key;
}
