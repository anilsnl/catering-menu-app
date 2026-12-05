// Cloudflare Pages güvenlik başlıkları ve SPA yönlendirmesi. Vite eklentisi build'de `_headers` ve
// `_redirects` olarak yazar (tenantPlugin). Kaynak: docs/plans/2026-12-04-admin-kabugu.md
import { createHash } from "node:crypto";

export type HeaderOptions = {
  /** Tenant'ın Supabase adresi: API, Auth, Realtime ve Storage görselleri. */
  supabaseUrl: string;
  /** `index.html`'e gömülen `<style>` içerikleri (ör. vurgu rengi); hash ile izinlenir. */
  inlineStyles?: readonly string[];
  /** Menu: a firm page's manifest is created at runtime and linked through a `blob:` URL (#24). */
  manifestBlob?: boolean;
  /** Paths revalidated on every request (service worker, manifest). */
  noCache?: readonly string[];
};

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

function origin(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:" && !LOCAL.test(u.origin)) {
    throw new Error(`Supabase adresi https olmalı: ${url}`);
  }
  return u;
}

const sha256 = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

/** Content-Security-Policy değeri. */
export function cspFor({ supabaseUrl, inlineStyles = [], manifestBlob = false }: HeaderOptions): string {
  const u = origin(supabaseUrl);
  const ws = `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`;
  return [
    "default-src 'self'",
    "script-src 'self'",
    `style-src 'self'${inlineStyles.map((s) => ` ${sha256(s)}`).join("")}`,
    // React `style` öznitelikleri (ör. dinamik genişlik); script çalıştıramaz
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' data: blob: ${u.origin}`,
    "font-src 'self'",
    `connect-src 'self' ${u.origin} ${ws}`,
    `manifest-src 'self'${manifestBlob ? " blob:" : ""}`,
    "worker-src 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}

/** Cloudflare Pages `_headers` dosyası. */
export function headersFile(options: HeaderOptions): string {
  const headers = [
    `Content-Security-Policy: ${cspFor(options)}`,
    "X-Content-Type-Options: nosniff",
    "Referrer-Policy: strict-origin-when-cross-origin",
    "Strict-Transport-Security: max-age=31536000; includeSubDomains",
    "Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy: same-origin",
    "X-Frame-Options: DENY",
  ];
  const noCache = (options.noCache ?? []).map((path) => `${path}\n  Cache-Control: no-cache\n`).join("");
  return `/*\n${headers.map((h) => `  ${h}`).join("\n")}\n${noCache}`;
}

/** SPA: bilinmeyen her yol uygulamaya düşer. */
export function redirectsFile(): string {
  return "/* /index.html 200\n";
}
