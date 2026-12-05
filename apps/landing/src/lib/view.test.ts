import { describe, expect, it } from "vitest";
import { parseContent } from "./content.ts";
import { buildView } from "./view.ts";

const TENANT = {
  i18n: { defaultLocale: "tr", locales: ["tr", "en"] },
  domains: { root: "ornek.com", menuSubdomain: "menu" },
  supabase: { url: "https://ornek.supabase.co" },
};

const content = parseContent({
  settings: {
    slogan_i18n: { tr: "Her gün taze" },
    whatsapp_phone: "+905321234567",
    whatsapp_message_i18n: { tr: "Merhaba, bilgi?", en: "Hello" },
  },
  slides: [{ image_path: "a".repeat(32) + "-jpg", title_i18n: { tr: "Bir", en: "One" } }],
  featured: [{ image_path: "b".repeat(32), image_bucket: "dishes", title_i18n: { tr: "Çorba" } }],
  contacts: [
    { full_name: "Ayşe Yılmaz", phone: "+905321112233", show_whatsapp: true },
    { full_name: "Ayşe Yılmaz", email: "a@b.co" },
  ],
});

describe("buildView", () => {
  it("uses the page locale and falls back to the default locale", () => {
    const en = buildView(content, TENANT, "en");
    expect(en.slogan).toBe("Her gün taze");
    expect(en.slides[0]!.title).toBe("One");
    expect(en.featured[0]!.title).toBe("Çorba");
  });

  it("serves images from Supabase in fitting sizes (srcset), format taken from the key", () => {
    const v = buildView(content, TENANT, "tr");
    expect(v.slides[0]!.src).toBe(
      `https://ornek.supabase.co/storage/v1/object/public/landing/${"a".repeat(32)}-jpg/1200.jpg`,
    );
    expect(v.slides[0]!.srcset.split(", ").map((x) => x.split(" ")[1])).toEqual(["400w", "800w", "1200w"]);
    expect(v.featured[0]!.image!.src).toContain("/public/dishes/");
  });

  it("builds WhatsApp and tel links, per-locale vCard paths and unique slugs for repeated names", () => {
    const tr = buildView(content, TENANT, "tr");
    expect(tr.whatsapp).toBe("https://wa.me/905321234567?text=Merhaba%2C%20bilgi%3F");
    expect(tr.phone).toEqual({
      e164: "+905321234567",
      display: "+90 532 123 45 67",
      tel: "tel:+905321234567",
    });
    expect(tr.contacts.map((c) => c.vcard)).toEqual(["/vcard/ayse-yilmaz.vcf", "/vcard/ayse-yilmaz-2.vcf"]);
    expect(tr.contacts[0]!.whatsapp).toBe("https://wa.me/905321112233?text=Merhaba%2C%20bilgi%3F");
    expect(tr.contacts[1]!.whatsapp).toBeNull();
    expect(buildView(content, TENANT, "en").contacts[0]!.vcard).toBe("/en/vcard/ayse-yilmaz.vcf");
  });

  it("marks client logos that need a light capsule on the dark page (#23 `_light` key)", () => {
    const firm = "00000000-0000-0000-0000-00000000f001";
    const withClients = parseContent({
      settings: { show_client_logos: true },
      clients: [
        { name: "Koyu Logo", logo_path: `${firm}/${"c".repeat(32)}_light-png` },
        { name: "Opak Logo", logo_path: `${firm}/${"d".repeat(32)}` },
      ],
    });
    expect(buildView(withClients, TENANT, "tr").clients).toEqual([
      {
        name: "Koyu Logo",
        logo: `https://ornek.supabase.co/storage/v1/object/public/firm-logos/${firm}/${"c".repeat(32)}_light-png/400.png`,
        capsule: true,
      },
      {
        name: "Opak Logo",
        logo: `https://ornek.supabase.co/storage/v1/object/public/firm-logos/${firm}/${"d".repeat(32)}/400.webp`,
        capsule: false,
      },
    ]);
  });

  it("points employee sign-in at the tenant's menu domain", () => {
    expect(buildView(content, TENANT, "tr").loginUrl).toBe("https://menu.ornek.com/");
  });
});
