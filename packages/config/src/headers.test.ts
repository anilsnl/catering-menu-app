import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cspFor, headersFile, redirectsFile } from "./headers.ts";

const supabaseUrl = "https://abc123.supabase.co";
const style = "html:root{--accent:#FF9F0A}";
const hash = `'sha256-${createHash("sha256").update(style).digest("base64")}'`;

const directives = (csp: string) =>
  Object.fromEntries(
    csp
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .map(([k, ...v]) => [k, v]),
  );

describe("güvenlik başlıkları", () => {
  it("CSP yalnızca kendi kökeni ve tenant'ın Supabase adresine izin verir", () => {
    const d = directives(cspFor({ supabaseUrl, inlineStyles: [style] }));
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["script-src"]).toEqual(["'self'"]);
    expect(d["connect-src"]).toEqual(["'self'", supabaseUrl, "wss://abc123.supabase.co"]);
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:", supabaseUrl]);
    expect(d["style-src"]).toEqual(["'self'", hash]);
    expect(d["style-src-attr"]).toEqual(["'unsafe-inline'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'none'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
  });

  it("script-src'de unsafe-inline ya da unsafe-eval yok", () => {
    const csp = cspFor({ supabaseUrl, inlineStyles: [style] });
    expect(csp).not.toMatch(/script-src[^;]*unsafe/);
  });

  it("Supabase adresi https değilse reddeder (yerel geliştirme hariç)", () => {
    expect(() => cspFor({ supabaseUrl: "http://evil.example" })).toThrow();
    expect(cspFor({ supabaseUrl: "http://127.0.0.1:54321" })).toContain("ws://127.0.0.1:54321");
  });

  it("_headers dosyası tüm yollara başlıkları uygular", () => {
    const file = headersFile({ supabaseUrl, inlineStyles: [style] });
    expect(file.split("\n")[0]).toBe("/*");
    for (const h of [
      "Content-Security-Policy:",
      "X-Content-Type-Options: nosniff",
      "Referrer-Policy: strict-origin-when-cross-origin",
      "Strict-Transport-Security: max-age=31536000; includeSubDomains",
      "Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
      "Cross-Origin-Opener-Policy: same-origin",
    ]) {
      expect(file).toContain(`  ${h}`);
    }
  });

  it("allows manifests from its own origin only; blob: can be added for the menu's per-firm manifest (never data:)", () => {
    expect(directives(cspFor({ supabaseUrl }))["manifest-src"]).toEqual(["'self'"]);
    const menu = directives(cspFor({ supabaseUrl, manifestBlob: true }));
    expect(menu["manifest-src"]).toEqual(["'self'", "blob:"]);
    expect(menu["worker-src"]).toEqual(["'self'"]);
    expect(cspFor({ supabaseUrl, manifestBlob: true })).not.toMatch(
      /data:[^;]*;?\s*$|manifest-src[^;]*data:/,
    );
  });

  it("revalidates the service worker and the manifest on every request", () => {
    const file = headersFile({ supabaseUrl, noCache: ["/sw.js", "/manifest.webmanifest"] });
    expect(file).toContain("/sw.js\n  Cache-Control: no-cache\n");
    expect(file).toContain("/manifest.webmanifest\n  Cache-Control: no-cache\n");
    expect(headersFile({ supabaseUrl })).not.toContain("no-cache");
  });

  it("SPA yönlendirmesi", () => {
    expect(redirectsFile()).toBe("/* /index.html 200\n");
  });
});
