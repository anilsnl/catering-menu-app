import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { expect, signInAs, test } from "./fixtures.ts";
import { F, MENU_HOST, mockFirms } from "./firmsMock.ts";

// Firma yetkilisinin "QR afişi" bölümü (#77). Taklit RLS gibi davranır: yetkili yalnızca kendi
// firmalarının satırını alır (yetkinin kendisi pgTAP'te: firm_short_code.test.sql).

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 720;
const preview = (page: Page, firm: string) => page.getByRole("figure", { name: `${firm} afiş önizlemesi` });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "yetkili");
});

test("menüde QR afişi; seçili firmanın afişi, adresi ve kodu; erişilebilir, 390 px'te taşmaz", async ({
  page,
}) => {
  const mock = await mockFirms(page, { visibleTo: [F.aksoy] });
  await page.goto("/");
  if (isMobile(page)) await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("link", { name: "QR afişi" }).click();
  await expect(page).toHaveURL(/\/qr-afisi$/);
  await expect(page.getByRole("heading", { level: 1, name: "QR afişi" })).toBeVisible();
  const p = preview(page, "Aksoy Lojistik");
  await expect(p).toContainText("Aksoy Lojistik çalışanları için");
  await expect(p).toContainText("7Q4-X9M");
  await expect(p.getByRole("img", { name: "Aksoy Lojistik menü QR kodu" }).locator("svg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yazdır / PDF olarak kaydet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "QR'ı PNG indir" })).toBeVisible();
  // Yalnızca kendi firması istenir; QR yenileme ve düzenleme yok
  expect(mock.rpc.map((c) => c.fn)).not.toContain("rotate_firm_qr");
  await expect(page.getByRole("button", { name: "QR'ı yenile" })).toHaveCount(0);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("birden fazla firması olan yetkili firmayı değiştirir; başka firmanın afişi açılmaz", async ({
  page,
}) => {
  await mockFirms(page, { visibleTo: [F.aksoy, F.nova] });
  await page.goto(`/qr-afisi?firma=${F.nova}`);
  await expect(preview(page, "Nova Yazılım")).toContainText("N0V-A34");
  // Yetkisiz firma (Doğa) adreste olsa da ilk firmaya düşer; satır RLS'ten zaten gelmez
  await page.goto(`/qr-afisi?firma=${F.doga}`);
  await expect(preview(page, "Aksoy Lojistik")).toContainText("7Q4-X9M");
  await expect(page.getByText("D0G-A12")).toHaveCount(0);
});

test("adres kopyalanır; afiş İngilizce seçilebilir", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockFirms(page, { visibleTo: [F.aksoy] });
  await page.goto("/qr-afisi");
  await page.getByRole("button", { name: "Giriş adresini kopyala" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Giriş adresi kopyalandı." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `https://${MENU_HOST}/aksoy-lojistik?q=0123456789abcdef0123456789abcdef`,
  );
  await page.getByRole("group", { name: "Afiş dili" }).getByRole("radio", { name: "English" }).check();
  await expect(preview(page, "Aksoy Lojistik")).toContainText("Type in your browser:");
});

test("yazdırma: A4'e tek sayfa, QR ≥ 8 cm; ekran ve baskı görüntüleri", async ({ page }, info) => {
  await mockFirms(page, { visibleTo: [F.aksoy] });
  await page.goto("/qr-afisi");
  await expect(preview(page, "Aksoy Lojistik").locator("svg")).toBeVisible();
  await page.screenshot({ path: info.outputPath("qr-afisi-ekran.png"), fullPage: true });

  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 794, height: 1123 }); // A4, 96 dpi
  await expect(page.locator("#root")).toBeHidden();
  const qr = await page.locator(".qp-print .fq-qr").boundingBox();
  expect(qr!.width).toBeGreaterThanOrEqual((8 * 96) / 2.54);
  await page.screenshot({ path: info.outputPath("qr-afisi-baski.png") });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("bölüm yalnızca firma yetkilisine: catering yöneticisi 403 görür", async ({ page }) => {
  await signInAs(page, "admin");
  await mockFirms(page);
  await page.goto("/qr-afisi");
  await expect(page.getByRole("heading", { level: 1, name: "Bu sayfaya erişimin yok" })).toBeVisible();
});
