// Shared image upload module (#73), used by Dishes (#12), Packages (#13), the firm logo (#23) and the landing
// editor (#28). Admin only: the menu and the landing never upload. Rendering a stored key always goes through
// `@cma/supabase/images › safeImageProps`, which never throws for an invalid key (#158); `imageUrl` throws.
//
//   const src = await readImage(file, { minSide: 800 });            // validation + EXIF orientation
//   const img = await prepareImage(src, { bucket: "dishes", aspect: 1, crop });
//   const key = await uploadImage(img);                              // the key stored in the column
//
//   Package cover: { bucket: "packages", aspect: 4 / 3 }              (centre crop)
//   Landing:       { bucket: "landing", aspect: 16 / 9 }
//   Firm logo:     { bucket: "firm-logos", folder: firmId, aspect: <source ratio or 1>, sizes: [400] }
//                  (#23, features/firms/FirmLogo.tsx; backdrop suffix in the key: `withLogoBackdrop`)
//
// Errors are `ImageError`; their text is `describeImageError(e)` → `t(key, params)` (`admin.images.errors.*`).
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
