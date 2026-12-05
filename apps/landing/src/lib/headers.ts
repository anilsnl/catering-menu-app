// Cloudflare Pages `_headers` (#29): admin/menü ile aynı güvenlik başlıkları (`@cma/config/headers`),
// HTML'e gömülen `<style>` içeriklerinin özeti CSP'de; vCard dosyaları `text/vcard`; Astro'nun
// içerik özetli dosyaları bir yıl önbellekte. Betik yalnızca `'self'` (satır içi betik yok).
import { headersFile } from "@cma/config/headers";

export type LandingHeaderOptions = {
  supabaseUrl: string;
  /** Build çıktısındaki satır içi `<style>` içerikleri (vurgu rengi) */
  inlineStyles: readonly string[];
  /** Varsayılan dil dışındaki diller: `/en/vcard/*` */
  otherLocales: readonly string[];
};

export function landingHeaders({ supabaseUrl, inlineStyles, otherLocales }: LandingHeaderOptions): string {
  const vcard = ["/vcard/*", ...otherLocales.map((l) => `/${l}/vcard/*`)]
    .map((p) => `${p}\n  Content-Type: text/vcard; charset=utf-8\n  Cache-Control: public, max-age=300\n`)
    .join("");
  return (
    headersFile({ supabaseUrl, inlineStyles: [...new Set(inlineStyles)] }) +
    vcard +
    "/_astro/*\n  Cache-Control: public, max-age=31536000, immutable\n"
  );
}

/** HTML'deki satır içi `<style>` içerikleri ve `src`siz, JSON olmayan `<script>` sayısı. */
export function inlineParts(html: string): { styles: string[]; scripts: number } {
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1] ?? "");
  const scripts = [...html.matchAll(/<script(\s[^>]*)?>/g)].filter((m) => {
    const attrs = m[1] ?? "";
    return !/\ssrc=/.test(attrs) && !/type="application\/ld\+json"/.test(attrs);
  }).length;
  return { styles, scripts };
}
