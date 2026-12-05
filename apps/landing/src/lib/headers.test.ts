import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { inlineParts, landingHeaders } from "./headers.ts";

describe("landing _headers", () => {
  it("CSP: betik yalnızca self, satır içi stil özetiyle; vCard türü; _astro önbelleği", () => {
    const style = "html:root{--accent:#FF9F0A}";
    const h = landingHeaders({
      supabaseUrl: "https://ornek.supabase.co",
      inlineStyles: [style, style],
      otherLocales: ["en"],
    });
    const hash = createHash("sha256").update(style).digest("base64");
    expect(h).toContain("script-src 'self';");
    expect(h).toContain(`style-src 'self' 'sha256-${hash}';`);
    expect(h).toContain("img-src 'self' data: blob: https://ornek.supabase.co");
    expect(h).toContain("frame-ancestors 'none'");
    expect(h).toContain("/vcard/*\n  Content-Type: text/vcard; charset=utf-8");
    expect(h).toContain("/en/vcard/*\n  Content-Type: text/vcard; charset=utf-8");
    expect(h).toContain("/_astro/*\n  Cache-Control: public, max-age=31536000, immutable");
  });

  it("satır içi parçalar: JSON-LD ve src'li betik sayılmaz", () => {
    const html =
      '<style>a{}</style><script type="application/ld+json">{}</script><script type="module" src="/_astro/a.js"></script><script>x()</script>';
    expect(inlineParts(html)).toEqual({ styles: ["a{}"], scripts: 1 });
  });
});
