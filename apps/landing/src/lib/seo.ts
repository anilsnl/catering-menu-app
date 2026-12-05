// SEO (#29): locale paths and hreflang, schema.org/LocalBusiness JSON-LD, sitemap.xml, robots.txt.
// The default locale lives at the root (`/`), the others under `/<locale>/`.

/** Page path of a locale. */
export const pathFor = (lang: string, defaultLocale: string) => (lang === defaultLocale ? "/" : `/${lang}/`);

/** All locale versions of the page plus `x-default` (default locale). Empty for a single-locale tenant. */
export function alternates(
  site: string,
  locales: readonly string[],
  defaultLocale: string,
): { hreflang: string; href: string }[] {
  if (locales.length < 2) return [];
  const abs = (p: string) => new URL(p, site).href;
  return [
    ...locales.map((l) => ({ hreflang: l, href: abs(pathFor(l, defaultLocale)) })),
    { hreflang: "x-default", href: abs(pathFor(defaultLocale, defaultLocale)) },
  ];
}

/** Open Graph locale code: `tr` → `tr_TR`, `en` → `en_US`. */
export const ogLocale = (lang: string) => ({ tr: "tr_TR", en: "en_US" })[lang] ?? lang;

export type BusinessInput = {
  name: string;
  url: string;
  description?: string | null;
  logo?: string | null;
  images: string[];
  telephone?: string | null;
  address?: string | null;
  mapUrl?: string | null;
  languages: readonly string[];
  contacts: { name: string; title?: string | null; telephone?: string | null; email?: string | null }[];
};

/** `schema.org/LocalBusiness`. Empty fields are omitted. */
export function localBusiness(b: BusinessInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: b.name,
    url: b.url,
  };
  if (b.description) out.description = b.description;
  if (b.logo) out.logo = b.logo;
  if (b.images.length) out.image = b.images;
  if (b.telephone) out.telephone = b.telephone;
  if (b.address) out.address = { "@type": "PostalAddress", streetAddress: b.address };
  if (b.mapUrl) out.hasMap = b.mapUrl;
  if (b.languages.length) out.knowsLanguage = [...b.languages];
  const points = b.contacts
    .filter((c) => c.telephone || c.email)
    .map((c) => {
      const p: Record<string, unknown> = { "@type": "ContactPoint", name: c.name };
      if (c.title) p.contactType = c.title;
      if (c.telephone) p.telephone = c.telephone;
      if (c.email) p.email = c.email;
      return p;
    });
  if (points.length) out.contactPoint = points;
  return out;
}

/** Safe inside `<script type="application/ld+json">`: `</script>` and HTML characters are escaped. */
export const serializeJsonLd = (data: unknown) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One `<url>` per locale version; versions link to each other with `xhtml:link`. */
export function sitemapXml(
  site: string,
  locales: readonly string[],
  defaultLocale: string,
  lastmod?: string | null,
): string {
  const alts = alternates(site, locales, defaultLocale);
  const urls = locales.map((l) => {
    const loc = new URL(pathFor(l, defaultLocale), site).href;
    const links = alts
      .map((a) => `    <xhtml:link rel="alternate" hreflang="${xml(a.hreflang)}" href="${xml(a.href)}"/>`)
      .join("\n");
    const mod = lastmod ? `\n    <lastmod>${xml(lastmod.slice(0, 10))}</lastmod>` : "";
    return `  <url>\n    <loc>${xml(loc)}</loc>${mod}${links ? `\n${links}` : ""}\n  </url>`;
  });
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    `${urls.join("\n")}\n</urlset>\n`
  );
}

export const robotsTxt = (site: string) =>
  `User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap.xml", site).href}\n`;
