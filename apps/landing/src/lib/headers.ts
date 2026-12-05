// Cloudflare Pages `_headers` (#29): the same security headers as admin/menu (`@cma/config/headers`),
// hashes of the `<style>` contents embedded in the HTML go into the CSP; vCard files are served as
// `text/vcard`; Astro's content-hashed files are cached for a year. Scripts only from `'self'`.
import { headersFile } from "@cma/config/headers";

export type LandingHeaderOptions = {
  supabaseUrl: string;
  /** Inline `<style>` contents in the build output (accent color) */
  inlineStyles: readonly string[];
  /** Locales other than the default: `/en/vcard/*` */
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

/** Inline `<style>` contents in the HTML and the number of `<script>` tags without `src` that are not JSON. */
export function inlineParts(html: string): { styles: string[]; scripts: number } {
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1] ?? "");
  const scripts = [...html.matchAll(/<script(\s[^>]*)?>/g)].filter((m) => {
    const attrs = m[1] ?? "";
    return !/\ssrc=/.test(attrs) && !/type="application\/ld\+json"/.test(attrs);
  }).length;
  return { styles, scripts };
}
