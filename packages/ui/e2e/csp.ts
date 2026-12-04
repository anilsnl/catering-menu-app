// Tarayıcı testlerinde Cloudflare Pages'teki CSP'yi uygular ve ihlalleri toplar.
// `vite preview` `_headers` dosyasını okumaz; belge yanıtlarına başlık burada eklenir.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/** `_headers` dosyasındaki CSP. `upgrade-insecure-requests` yerel http sunucusunda çıkarılır. */
export function cspFromHeadersFile(path: string): string {
  const line = readFileSync(path, "utf8")
    .split("\n")
    .find((l) => l.trim().startsWith("Content-Security-Policy:"));
  if (!line) throw new Error(`${path} içinde CSP yok`);
  return line
    .slice(line.indexOf(":") + 1)
    .trim()
    .replace(/;\s*upgrade-insecure-requests/, "");
}

/**
 * @param origin Test sunucusunun kökeni (ör. http://127.0.0.1:5180)
 * @returns İhlaller; test sonunda boş olmalı.
 */
export async function enforceCsp(page: Page, origin: string, headersFile: string): Promise<string[]> {
  const csp = cspFromHeadersFile(headersFile);
  const violations: string[] = [];
  await page.exposeFunction("__cspViolation", (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      // @ts-expect-error test köprüsü
      window.__cspViolation(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  await page.route(`${origin}/**`, async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": csp } });
  });
  return violations;
}
