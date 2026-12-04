// Playwright testleri için axe yardımcısı: @cma/ui ve uygulamalar aynı kuralları kullanır.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";

// Betik etiketi yerine DevTools değerlendirmesiyle enjekte edilir: sayfanın CSP'si (script-src 'self')
// test aracını engellemez, CSP de test için gevşetilmez.
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

export type AxeViolation = {
  id: string;
  help: string;
  nodes: { target: string[]; failureSummary?: string }[];
};

/** WCAG 2.1 A + AA ihlalleri. */
export async function axe(page: Page): Promise<AxeViolation[]> {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() =>
    // @ts-expect-error axe sayfaya enjekte edildi
    window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    }),
  );
  return (result as { violations: AxeViolation[] }).violations;
}

/** Okunur özet: test çıktısında hangi öğenin neden kaldığı görünsün. */
export const axeSummary = (v: AxeViolation[]) =>
  v.map(
    (x) =>
      `${x.id}: ${x.help}\n  ${x.nodes.map((n) => `${n.target.join(" ")} — ${n.failureSummary ?? ""}`).join("\n  ")}`,
  );

/** Sayfa yatay kaydırma gerektiriyor mu (390 px kabul kriteri). */
export async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}
