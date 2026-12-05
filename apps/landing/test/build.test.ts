// Landing build output (#29): real Astro builds with fixture content (and with empty content); HTML,
// vCards, JSON-LD, hreflang, sitemap and CSP headers are checked from the files. No network access.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const APP = fileURLToPath(new URL("..", import.meta.url));
const FIXTURE = join(APP, "src/fixtures/content.json");
const ASTRO = join(APP, "node_modules/astro/bin/astro.mjs");
const SUPABASE = JSON.parse(readFileSync(join(APP, "../../tenants/aroma-yemek/tenant.json"), "utf8")).supabase
  .url as string;

async function build(env: Record<string, string>): Promise<string> {
  const out = mkdtempSync(join(tmpdir(), "cma-landing-"));
  await run(process.execPath, [ASTRO, "build", "--outDir", out], {
    cwd: APP,
    env: { ...process.env, TENANT: "aroma-yemek", LANDING_CONTENT: "", LANDING_CONTENT_FILE: "", ...env },
    timeout: 120_000,
  });
  return out;
}

let full = "";
let empty = "";
const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const tags = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[0]);
const decode = (s: string) =>
  s
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');

// Sequential: two concurrent builds of the same project race on `.astro/` and the Vite cache
beforeAll(async () => {
  full = await build({ LANDING_CONTENT_FILE: FIXTURE });
  empty = await build({ LANDING_CONTENT: "empty" });
}, 240_000);
afterAll(() => {
  for (const d of [full, empty]) if (d) rmSync(d, { recursive: true, force: true });
});

describe("locales and SEO", () => {
  it("serves Turkish at / and English at /en/ with correct hreflang and canonical", () => {
    const tr = read(full, "index.html");
    const en = read(full, "en/index.html");
    expect(tr).toMatch(/<html lang="tr"/);
    expect(en).toMatch(/<html lang="en"/);
    for (const html of [tr, en]) {
      const alts = tags(html, /<link rel="alternate"[^>]*>/g).map((t) => [
        attr(t, "hreflang"),
        attr(t, "href"),
      ]);
      expect(alts).toEqual([
        ["tr", "https://aromayemek.com/"],
        ["en", "https://aromayemek.com/en/"],
        ["x-default", "https://aromayemek.com/"],
      ]);
    }
    expect(tr).toContain('<link rel="canonical" href="https://aromayemek.com/">');
    expect(en).toContain('<link rel="canonical" href="https://aromayemek.com/en/">');
  });

  it("writes title, description and Open Graph", () => {
    const tr = read(full, "index.html");
    expect(tr).toContain("<title>Kurumsal yemek hizmeti · Aroma Yemek</title>");
    expect(attr(tags(tr, /<meta name="description"[^>]*>/g)[0]!, "content")).toMatch(
      /^Kurumsal yemek hizmeti\. Aroma Yemek:/,
    );
    expect(tr).toContain('<meta property="og:locale" content="tr_TR">');
    expect(tr).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(tr).toContain(
      `<meta property="og:image" content="${SUPABASE}/storage/v1/object/public/landing/${"a".repeat(32)}/1200.webp">`,
    );
    expect(read(full, "en/index.html")).toContain("<title>Corporate catering · Aroma Yemek</title>");
  });

  it("embeds schema.org/LocalBusiness JSON-LD", () => {
    const json = read(full, "index.html").match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )![1]!;
    const ld = JSON.parse(json) as Record<string, unknown>;
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Aroma Yemek",
      url: "https://aromayemek.com/",
      telephone: "+905321234567",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Merkez Mah. Örnek Sk. No 1, Kağıthane / İstanbul",
      },
      hasMap: "https://maps.app.goo.gl/ornek",
      knowsLanguage: ["tr", "en"],
    });
    expect(ld.contactPoint).toEqual([
      {
        "@type": "ContactPoint",
        name: "Ayşe Yılmaz",
        contactType: "Genel Müdür",
        telephone: "+905321112233",
        email: "ayse@ornek.com",
      },
      {
        "@type": "ContactPoint",
        name: "Mehmet Demir",
        contactType: "Satış",
        telephone: "+902125550102",
        email: "mehmet@ornek.com",
      },
    ]);
  });

  it("writes sitemap.xml and robots.txt", () => {
    const sm = read(full, "sitemap.xml");
    expect(sm).toContain("<loc>https://aromayemek.com/</loc>");
    expect(sm).toContain("<loc>https://aromayemek.com/en/</loc>");
    expect(sm).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://aromayemek.com/en/"/>');
    expect(read(full, "robots.txt")).toContain("Sitemap: https://aromayemek.com/sitemap.xml");
  });
});

describe("content", () => {
  it("renders sections from published content per locale, falling back to the default locale", () => {
    const tr = read(full, "index.html");
    const en = read(full, "en/index.html");
    expect(tr).toContain(">Her gün taze, her gün ev lezzeti</p>");
    expect(en).toContain(">Fresh every day, homemade every day</p>");
    expect(en).toContain(">Diyet ve vejetaryen seçenekler</p>"); // no English text → Turkish
    for (const d of ["Hünkâr beğendi", "Fırında levrek", "Mercimek çorbası", "Şef tabağı"])
      expect(tr).toContain(`>${d}</h3>`);
    expect(tr).toContain(">Ayşe Yılmaz</h3>");
    const logo = tags(
      tr,
      /<img src="[^"]+\/firm-logos\/00000000-0000-0000-0000-00000000f002\/6{32}-png\/400\.png"[^>]*>/g,
    );
    expect(logo.map((tag) => attr(tag, "alt"))).toEqual(["Nova Yazılım"]);
    // Only the logo whose key carries `_light` sits on a light capsule
    expect(tags(tr, /<li class="lp-client[^"]*"/g)).toEqual([
      '<li class="lp-client"',
      '<li class="lp-client"',
      '<li class="lp-client lp-client--capsule"',
    ]);
  });

  it("renders WhatsApp and tel links; employee sign-in points at the tenant's menu domain", () => {
    const tr = decode(read(full, "index.html"));
    expect(tr).toContain(
      'href="https://wa.me/905321234567?text=Merhaba%2C%20yemek%20hizmetiniz%20hakk%C4%B1nda%20bilgi%20almak%20istiyorum."',
    );
    expect(tr).toContain('href="https://wa.me/905321112233?text=');
    expect(tr).toContain('href="tel:+905321112233"');
    expect(tr).toContain('href="tel:+902125550102"');
    // Mehmet's WhatsApp button is turned off
    expect(tr).not.toContain("wa.me/902125550102");
    expect(tags(tr, /<a[^>]*href="https:\/\/menu\.aromayemek\.com\/"[^>]*>/g).length).toBeGreaterThanOrEqual(
      2,
    );
    // Fixed bottom bar on mobile: Call and WhatsApp
    const bar = tr.match(/<nav class="lp-bar"[\s\S]*?<\/nav>/)![0];
    expect(bar).toContain('href="tel:+905321234567"');
    expect(bar).toContain('href="https://wa.me/905321234567?text=');
  });

  it("serves Supabase images in fitting sizes: srcset 400/800/1200, lazy except the first slide", () => {
    const tr = read(full, "index.html");
    const imgs = tags(tr, /<img [^>]*>/g).filter((t) => attr(t, "src")?.startsWith(SUPABASE));
    const hero = imgs.filter((t) => attr(t, "class") === "lp-hero__img");
    expect(hero).toHaveLength(4);
    expect(attr(hero[2]!, "src")).toBe(
      `${SUPABASE}/storage/v1/object/public/landing/${"c".repeat(32)}-jpg/1200.jpg`,
    );
    expect(
      attr(hero[0]!, "srcset")!
        .split(", ")
        .map((x) => x.split(" ")[1]),
    ).toEqual(["400w", "800w", "1200w"]);
    expect(attr(hero[0]!, "sizes")).toBeTruthy();
    expect(hero.slice(1).every((t) => attr(t, "loading") === "lazy")).toBe(true);
    const dishes = imgs.filter((t) => attr(t, "class") === "lp-dish__img");
    expect(dishes).toHaveLength(4);
    expect(dishes.every((t) => attr(t, "loading") === "lazy" && attr(t, "srcset")?.includes("400w"))).toBe(
      true,
    );
    expect(attr(dishes[3]!, "src")).toContain(`/public/landing/${"4".repeat(32)}-jpg/800.jpg`);
  });
});

describe("without JS and with reduced motion", () => {
  it("shows the first slide and its image without JS; other slides and controls are hidden", () => {
    const tr = read(full, "index.html");
    const slides = tags(tr, /<div class="lp-hero__slide"[^>]*>/g);
    expect(slides).toHaveLength(4);
    expect(slides[0]).not.toMatch(/\shidden/);
    expect(slides.slice(1).every((s) => /\shidden/.test(s))).toBe(true);
    const first = tags(tr, /<img [^>]*class="lp-hero__img"[^>]*>/g)[0]!;
    expect(attr(first, "loading")).toBe("eager");
    expect(attr(first, "fetchpriority")).toBe("high");
    expect(tr).toMatch(/<div class="lp-hero__controls glass" data-controls hidden/);
    // CSS never hides the first slide; hiding uses only the hidden attribute
    const css = readFileSync(join(full, "_astro", readdirAstro(full, ".css")), "utf8");
    expect(css).not.toMatch(/\.lp-hero__slide\{[^}]*display:\s*none/);
  });

  it("animates transitions only with prefers-reduced-motion: no-preference; the slider script reads the preference", () => {
    const css = readFileSync(join(full, "_astro", readdirAstro(full, ".css")), "utf8");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion:\s*no-preference\)\{\.lp-hero__slide:not\(\[hidden\]\)>\*\{animation:/,
    );
    const js = readFileSync(join(full, "_astro", readdirAstro(full, ".js")), "utf8");
    expect(js).toContain("(prefers-reduced-motion: reduce)");
    expect(js.length).toBeLessThan(4_000); // the only script on first load stays small
  });

  it("keeps slider controls at touch-target size: narrow screens swap the dot buttons for a position counter", () => {
    const tr = read(full, "index.html");
    const count = tags(tr, /<span class="lp-hero__count"[^>]*>[^<]*<\/span>/g);
    expect(count).toHaveLength(1);
    expect(attr(count[0]!, "aria-hidden")).toBe("true"); // slide groups already carry "n of count"
    expect(count[0]).toContain(">1 / 4</span>");
    const css = readFileSync(join(full, "_astro", readdirAstro(full, ".css")), "utf8");
    // The minifier rewrites `max-width: 720px` as the range syntax `width<=720px`
    expect(css).toMatch(
      /@media \((?:max-width:\s*|width<=)720px\)\{[^@]*\.lp-hero__controls \.lp-dot\{display:none\}/,
    );
    expect(css).not.toMatch(/\.lp-dot\{width:28px/);
    const js = readFileSync(join(full, "_astro", readdirAstro(full, ".js")), "utf8");
    expect(js).toContain("[data-count]");
  });
});

function readdirAstro(dir: string, ext: string): string {
  const files = readdirSync(join(dir, "_astro"));
  const f = files.find((x) => x.endsWith(ext));
  if (!f) throw new Error(`no _astro/*${ext} file`);
  return f;
}

describe("vCard", () => {
  it("writes a .vcf per contact with its fields and a per-locale job title", () => {
    const tr = read(full, "vcard/ayse-yilmaz.vcf");
    expect(tr.split("\r\n")).toEqual(
      expect.arrayContaining([
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:Yılmaz;Ayşe;;;",
        "FN:Ayşe Yılmaz",
        "ORG:Aroma Yemek",
        "TITLE:Genel Müdür",
        "TEL;TYPE=CELL,VOICE:+905321112233",
        "EMAIL;TYPE=INTERNET,WORK:ayse@ornek.com",
        "URL:https://aromayemek.com/",
        "END:VCARD",
      ]),
    );
    expect(read(full, "en/vcard/ayse-yilmaz.vcf")).toContain("TITLE:General Manager\r\n");
    expect(read(full, "vcard/mehmet-demir.vcf")).toContain("TEL;TYPE=WORK,VOICE:+902125550102\r\n");
    expect(read(full, "index.html")).toContain('href="/vcard/ayse-yilmaz.vcf" type="text/vcard"');
    expect(read(full, "en/index.html")).toContain('href="/en/vcard/ayse-yilmaz.vcf" type="text/vcard"');
  });
});

describe("security headers", () => {
  it("writes _headers with a CSP hash for the inline style, no inline scripts (JSON-LD is data) and the vCard type", () => {
    const headers = read(full, "_headers");
    const html = read(full, "index.html");
    const style = html.match(/<style>([\s\S]*?)<\/style>/)![1]!;
    expect(headers).toContain(`'sha256-${createHash("sha256").update(style).digest("base64")}'`);
    expect(headers).toContain("script-src 'self';");
    const scripts = tags(html, /<script[^>]*>/g);
    expect(scripts.every((s) => attr(s, "src") || attr(s, "type") === "application/ld+json")).toBe(true);
    expect(headers).toMatch(/\/vcard\/\*\n {2}Content-Type: text\/vcard; charset=utf-8/);
  });
});

describe("empty content (Supabase unreachable or never published)", () => {
  it("renders a proper page: default hero and how-it-works, no empty sections and no vCards", () => {
    const tr = read(empty, "index.html");
    expect(tr).toContain(">Kurumsal yemek hizmeti</h1>");
    expect(tr).toContain(">Her gün taze, her gün ev lezzeti</p>");
    expect(tr).toContain('id="how"');
    expect(tr).not.toContain('id="dishes"');
    expect(tr).not.toContain('id="contact"');
    expect(tr).not.toContain("lp-bar");
    expect(tr).not.toContain("data-controls");
    expect(existsSync(join(empty, "vcard"))).toBe(false);
    expect(read(empty, "sitemap.xml")).not.toContain("<lastmod>");
    const ld = JSON.parse(
      tr.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!,
    ) as object;
    expect(Object.keys(ld)).toEqual(["@context", "@type", "name", "url", "logo", "knowsLanguage"]);
  });
});
