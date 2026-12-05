// Ortak görsel yükleme modülü (#73). Yemekler (#12), Paketler (#13) ve firma logosu (#23) kullanır;
// landing (#28) için de aynı akış. Yalnızca admin'de: menü ve landing yükleme yapmaz,
// görseli `@cma/supabase/images › imageUrl / imageSrcSet` ile gösterir.
//
//   const src = await readImage(file, { minSide: 800 });            // denetim + EXIF yönü
//   const img = await prepareImage(src, { bucket: "dishes", aspect: 1, crop });
//   const key = await uploadImage(img);                              // kolona yazılacak anahtar
//
//   Paket kapağı:  { bucket: "packages", aspect: 4 / 3 }              (ortadan kırpma)
//   Landing:       { bucket: "landing", aspect: 16 / 9 }
//   Firma logosu:  { bucket: "firm-logos", folder: firmId, aspect: <kaynağın oranı ya da 1>, sizes: [400] }
//                  (#23, features/firms/FirmLogo.tsx; zemin eki anahtara: `withLogoBackdrop`)
//
// Hatalar `ImageError`; metni `describeImageError(e)` → `t(key, params)` (`admin.images.errors.*`).
export { DEFAULT_CROP, cropRect, type Crop } from "./crop.ts";
export { ImageError, describeImageError, type ImageErrorCode } from "./encode.ts";
export {
  drawCrop,
  prepareImage,
  readImage,
  type PrepareOptions,
  type PreparedImage,
  type SourceImage,
} from "./canvas.ts";
export { CACHE_CONTROL, uploadImage } from "./upload.ts";
