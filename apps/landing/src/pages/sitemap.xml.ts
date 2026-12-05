import type { APIRoute } from "astro";
import tenant from "virtual:tenant";
import { getContent } from "../lib/data.ts";
import { sitemapXml } from "../lib/seo.ts";

export const GET: APIRoute = async ({ site }) => {
  const content = await getContent();
  const base = site?.href ?? `https://${tenant.domains.root}/`;
  return new Response(
    sitemapXml(base, tenant.i18n.locales, tenant.i18n.defaultLocale, content.published_at),
    {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    },
  );
};
