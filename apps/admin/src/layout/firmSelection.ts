// Firma yetkilisinin seçili firması (#70). Seçim adreste tutulur (`?firma=<id>`), böylece bölümler
// arası geçişte, yenilemede ve paylaşılan bağlantıda korunur. Yetki yine sunucuda (RLS): buradaki
// çözüm yalnızca hangi firmanın gösterileceğini belirler.

/** Seçili firmanın adres parametresi. Yöneticiler ekranında da firma filtresidir. */
export const FIRM_PARAM = "firma";

/** Adresteki id kişinin firmalarından biriyse o firma; yoksa, geçersizse ya da yetkisizse ilk firma. */
export function resolveFirm<F extends { id: string }>(
  firms: readonly F[],
  requested: string | null,
): F | null {
  return firms.find((f) => f.id === requested) ?? firms[0] ?? null;
}

/** Bölüm bağlantısına seçili firmayı ekler: `/mutabakat` → `/mutabakat?firma=<id>`. */
export function withFirm(path: string, firmId: string | null | undefined): string {
  return firmId ? `${path}?${new URLSearchParams({ [FIRM_PARAM]: firmId })}` : path;
}
