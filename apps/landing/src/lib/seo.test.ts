import { describe, expect, it } from "vitest";
import { alternates, localBusiness, ogLocale, robotsTxt, serializeJsonLd, sitemapXml } from "./seo.ts";

const SITE = "https://aromayemek.com";

describe("hreflang", () => {
  it("/ Türkçe, /en/ İngilizce, x-default kök", () => {
    expect(alternates(SITE, ["tr", "en"], "tr")).toEqual([
      { hreflang: "tr", href: "https://aromayemek.com/" },
      { hreflang: "en", href: "https://aromayemek.com/en/" },
      { hreflang: "x-default", href: "https://aromayemek.com/" },
    ]);
  });
  it("varsayılan dil İngilizce olan tenant'ta kök İngilizce", () => {
    expect(alternates(SITE, ["en", "tr"], "en").map((a) => a.href)).toEqual([
      "https://aromayemek.com/",
      "https://aromayemek.com/tr/",
      "https://aromayemek.com/",
    ]);
  });
  it("tek dilde alternatif yok", () => {
    expect(alternates(SITE, ["tr"], "tr")).toEqual([]);
  });
  it("Open Graph yerel kodu", () => {
    expect(ogLocale("tr")).toBe("tr_TR");
    expect(ogLocale("en")).toBe("en_US");
  });
});

describe("JSON-LD", () => {
  it("LocalBusiness: ad, adres, telefon, harita, iletişim noktaları; boş alan yok", () => {
    const ld = localBusiness({
      name: "Aroma Yemek",
      url: "https://aromayemek.com/",
      description: "Her gün taze",
      images: ["https://x.supabase.co/a/1200.webp"],
      telephone: "+905321234567",
      address: "Kağıthane, İstanbul",
      mapUrl: "https://maps.app.goo.gl/x",
      languages: ["tr", "en"],
      contacts: [
        { name: "Ayşe Yılmaz", title: "Genel Müdür", telephone: "+905321112233", email: "a@b.co" },
        { name: "Telefonsuz" },
      ],
    });
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Aroma Yemek",
      url: "https://aromayemek.com/",
      description: "Her gün taze",
      image: ["https://x.supabase.co/a/1200.webp"],
      telephone: "+905321234567",
      address: { "@type": "PostalAddress", streetAddress: "Kağıthane, İstanbul" },
      hasMap: "https://maps.app.goo.gl/x",
      knowsLanguage: ["tr", "en"],
      contactPoint: [
        {
          "@type": "ContactPoint",
          name: "Ayşe Yılmaz",
          contactType: "Genel Müdür",
          telephone: "+905321112233",
          email: "a@b.co",
        },
      ],
    });
    expect(
      Object.keys(localBusiness({ name: "A", url: SITE, images: [], languages: [], contacts: [] })),
    ).toEqual(["@context", "@type", "name", "url"]);
  });

  it("script etiketinden kaçamaz", () => {
    const s = serializeJsonLd({ name: "</script><script>alert(1)</script> & \u2028" });
    expect(s).not.toMatch(/<|>|&|\u2028/);
    expect(JSON.parse(s)).toEqual({ name: "</script><script>alert(1)</script> & \u2028" });
  });
});

describe("sitemap ve robots", () => {
  it("her dil bir url, xhtml:link alternatifleri", () => {
    const x = sitemapXml(SITE, ["tr", "en"], "tr", "2026-12-05T10:00:00Z");
    expect(x).toContain("<loc>https://aromayemek.com/</loc>");
    expect(x).toContain("<loc>https://aromayemek.com/en/</loc>");
    expect(x).toContain("<lastmod>2026-12-05</lastmod>");
    expect(x.match(/<xhtml:link /g)).toHaveLength(6);
    expect(x).toContain('hreflang="x-default" href="https://aromayemek.com/"');
  });
  it("robots.txt site haritasını gösterir", () => {
    expect(robotsTxt(SITE)).toBe("User-agent: *\nAllow: /\n\nSitemap: https://aromayemek.com/sitemap.xml\n");
  });
});
