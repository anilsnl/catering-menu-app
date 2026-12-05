// One vCard per contact at build time (#29): `/vcard/<name>.vcf`, in other locales
// `/<locale>/vcard/<name>.vcf` (job title in that locale). The "Add to contacts" link points here.
import type { APIRoute, GetStaticPaths } from "astro";
import tenant from "virtual:tenant";
import { getContent } from "../../../lib/data.ts";
import { pathFor } from "../../../lib/seo.ts";
import { vcard } from "../../../lib/vcard.ts";
import { buildView, type ContactView } from "../../../lib/view.ts";

export const getStaticPaths = (async () => {
  const content = await getContent();
  return tenant.i18n.locales.flatMap((lang) =>
    buildView(content, tenant, lang).contacts.map((contact) => ({
      params: { locale: lang === tenant.i18n.defaultLocale ? undefined : lang, slug: contact.slug },
      props: { lang, contact },
    })),
  );
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props, site }) => {
  const { lang, contact } = props as { lang: string; contact: ContactView };
  const view = buildView(await getContent(), tenant, lang);
  const base = site?.href ?? `https://${tenant.domains.root}/`;
  const body = vcard({
    fullName: contact.name,
    title: contact.title,
    org: tenant.name,
    phone: contact.phone?.e164,
    email: contact.email,
    address: view.address,
    url: new URL(pathFor(lang, tenant.i18n.defaultLocale), base).href,
  });
  return new Response(body, { headers: { "Content-Type": "text/vcard; charset=utf-8" } });
};
