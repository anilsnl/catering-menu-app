// Co-branding (#23): catering ana marka, abone firma küçük "<Firma> için" rozeti. Saf; Vitest ile sınanır
// (tenant ve Storage adresi parametre). Bileşenler: components/Brand.tsx.
import { logoBackdrop, safeImageProps } from "@cma/supabase/images";

export type CateringMark = { kind: "logo"; src: string; capsule: boolean } | { kind: "text" };

/**
 * Menü koyu zeminlidir: koyu zemin logosu (`brand.logoDark`) olduğu gibi; yalnızca açık zemin logosu
 * (`brand.logo`) varsa açık kapsülde; hiç logo yoksa tenant adı metin olarak.
 */
export function cateringMark(brand: { logo?: string; logoDark?: string }): CateringMark {
  if (brand.logoDark) return { kind: "logo", src: brand.logoDark, capsule: false };
  if (brand.logo) return { kind: "logo", src: brand.logo, capsule: true };
  return { kind: "text" };
}

export type FirmBadgeModel = { name: string; logo: { src: string; capsule: boolean } | null };

/**
 * Firma rozeti: `features.coBranding` kapalıysa yok. Logo yoksa (ya da anahtar bozuksa) yalnızca ad.
 * Koyu zeminde okunmayan logo (`<hash>_light`, yüklemede hesaplanır) açık kapsülde gösterilir.
 */
export function firmBadge(
  firm: { name: string; logo_path: string | null },
  { enabled, supabaseUrl }: { enabled: boolean; supabaseUrl: string },
): FirmBadgeModel | null {
  if (!enabled) return null;
  if (!firm.logo_path) return { name: firm.name, logo: null };
  // An invalid key (a bad row) also leaves the name only
  const { src } = safeImageProps(supabaseUrl, "firm-logos", firm.logo_path);
  if (!src) return { name: firm.name, logo: null };
  return { name: firm.name, logo: { src, capsule: logoBackdrop(firm.logo_path) === "light" } };
}
