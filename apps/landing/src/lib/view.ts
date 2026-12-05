// Published content + tenant → the page model for one locale (#29). Pure; Astro components only render it.
import { localized } from "@cma/i18n";
import type { LandingContent } from "./content.ts";
import { formatPhone, telHref, whatsappHref } from "./phone.ts";
import { pathFor } from "./seo.ts";
import { uniqueSlugs } from "./slug.ts";
import { imageSrcSet, imageUrl, logoBackdrop } from "./supabase.ts";

export type Img = { src: string; srcset: string };
export type Phone = { e164: string; display: string; tel: string };

export type ContactView = {
  name: string;
  title: string;
  phone: Phone | null;
  email: string | null;
  whatsapp: string | null;
  vcard: string;
  slug: string;
};

export type LandingView = {
  lang: string;
  slogan: string;
  slides: (Img & { title: string; subtitle: string })[];
  featured: { image: Img | null; title: string; subtitle: string }[];
  contacts: ContactView[];
  /** General WhatsApp link (hero and bottom bar) */
  whatsapp: string | null;
  /** For "Call": the general WhatsApp number, else the first contact's phone */
  phone: Phone | null;
  address: string | null;
  mapUrl: string | null;
  openingHours: string;
  /** `capsule`: a logo that is unreadable on a dark background gets a light capsule (#23) */
  clients: { name: string; logo: string; capsule: boolean }[];
  /** Employee sign-in: `https://menu.<domain>/` */
  loginUrl: string;
};

export type TenantLike = {
  i18n: { defaultLocale: string; locales: readonly string[] };
  domains: { root: string; menuSubdomain: string };
  supabase: { url: string };
};

const phoneOf = (e164: string | null): Phone | null =>
  e164 ? { e164, display: formatPhone(e164), tel: telHref(e164) } : null;

/** vCard path: `/vcard/<name>.vcf` (default locale), `/en/vcard/<name>.vcf`. */
export const vcardPath = (lang: string, defaultLocale: string, slug: string) =>
  `${pathFor(lang, defaultLocale)}vcard/${slug}.vcf`;

export function buildView(content: LandingContent, tenant: TenantLike, lang: string): LandingView {
  const def = tenant.i18n.defaultLocale;
  const text = (v: Record<string, string>) => localized(v, lang, def);
  const url = tenant.supabase.url;
  const s = content.settings;
  const message = text(s.whatsapp_message_i18n);
  const slugs = uniqueSlugs(content.contacts.map((c) => c.full_name));

  const contacts: ContactView[] = content.contacts.map((c, i) => ({
    name: c.full_name,
    title: text(c.title_i18n),
    phone: phoneOf(c.phone),
    email: c.email,
    whatsapp: c.show_whatsapp && c.phone ? whatsappHref(c.phone, message) : null,
    slug: slugs[i]!,
    vcard: vcardPath(lang, def, slugs[i]!),
  }));

  return {
    lang,
    slogan: text(s.slogan_i18n),
    slides: content.slides.map((sl) => ({
      src: imageUrl(url, "landing", sl.image_path, 1200),
      srcset: imageSrcSet(url, "landing", sl.image_path),
      title: text(sl.title_i18n),
      subtitle: text(sl.subtitle_i18n),
    })),
    featured: content.featured.map((f) => ({
      image:
        f.image_path && f.image_bucket
          ? {
              src: imageUrl(url, f.image_bucket, f.image_path, 800),
              srcset: imageSrcSet(url, f.image_bucket, f.image_path),
            }
          : null,
      title: text(f.title_i18n),
      subtitle: text(f.subtitle_i18n),
    })),
    contacts,
    whatsapp: s.whatsapp_phone ? whatsappHref(s.whatsapp_phone, message) : null,
    phone: phoneOf(s.whatsapp_phone ?? content.contacts.find((c) => c.phone)?.phone ?? null),
    address: s.address,
    mapUrl: s.map_url,
    openingHours: text(s.opening_hours_i18n),
    clients: content.clients.map((c) => ({
      name: c.name,
      logo: imageUrl(url, "firm-logos", c.logo_path, 400),
      capsule: logoBackdrop(c.logo_path) === "light",
    })),
    loginUrl: `https://${tenant.domains.menuSubdomain}.${tenant.domains.root}/`,
  };
}
