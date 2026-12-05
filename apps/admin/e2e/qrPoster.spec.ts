import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";
import { F, MENU_HOST, logoPng, mockFirms } from "./firmsMock.ts";

// Firma yetkilisinin "QR afişi" bölümü (#77). Taklit RLS gibi davranır: yetkili yalnızca kendi
// firmalarının satırını alır (yetkinin kendisi pgTAP'te: firm_short_code.test.sql).

const SUPABASE_RPC = `${SUPABASE}/rest/v1/rpc`;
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

// ---------------------------------------------------------------------------
// Firma logosu (#23): yetkili kendi firmasının logosunu burada yükler; sonuç afişte hemen görünür
// ---------------------------------------------------------------------------

const logoRegion = (page: Page) => page.getByRole("region", { name: "Firma logosu" });

async function uploadLogo(page: Page, ink: [number, number, number]) {
  const logo = logoRegion(page);
  const chooser = page.waitForEvent("filechooser");
  await logo.getByRole("button", { name: /^Logo(yu değiştir| seç)$/ }).click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: logoPng(ink) });
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");
}

test("yetkili kendi firmasının logosunu yükler: kendi klasörüne, set_firm_logo kendi firmasıyla; afişte görünür", async ({
  page,
}, info) => {
  const mock = await mockFirms(page, { visibleTo: [F.aksoy] });
  await page.goto("/qr-afisi");
  await expect(logoRegion(page).getByRole("heading", { level: 2, name: "Firma logosu" })).toBeVisible();
  await expect(logoRegion(page).getByText("Logo yok: menüde firma adı yazıyla görünür.")).toBeVisible();
  const p = preview(page, "Aksoy Lojistik");
  await expect(p.getByRole("img", { name: "Aksoy Lojistik logosu" })).toHaveCount(0);

  await uploadLogo(page, [16, 32, 96]);
  expect(mock.uploads.map((u) => u.path)).toEqual([
    expect.stringMatching(new RegExp(`^${F.aksoy}/[0-9a-f]{32}_light/400\\.webp$`)),
  ]);
  const key = mock.uploads[0]!.path.replace(/\/400\.webp$/, "");
  expect(mock.rpc.filter((c) => c.fn === "set_firm_logo").map((c) => c.body)).toEqual([
    { p_firm_id: F.aksoy, p_key: key },
  ]);
  // Afiş önizlemesi yeniden yüklemeden logoyu gösterir; koyu çizim kâğıtta kapsülsüz
  const posterLogo = p.getByRole("img", { name: "Aksoy Lojistik logosu" });
  await expect(posterLogo).toHaveAttribute("src", new RegExp(`/firm-logos/${key}/400\\.webp$`));
  await expect.poll(() => posterLogo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(400);
  await expect(p.locator(".qp-firm-logo--dark")).toHaveCount(0);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.screenshot({ path: info.outputPath("qr-afisi-logo.png"), fullPage: true });

  // Baskı: tek sayfa, QR ≥ 8 cm, logo kâğıtta, içerik taşmaz
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 794, height: 1123 });
  const sheet = page.locator(".qp-print .qp-sheet");
  // Kâğıt kopyası ekran okuyucudan gizli (aria-hidden); görsel olarak denetlenir
  await expect(sheet.locator(".qp-firm-logo img")).toBeVisible();
  expect(await sheet.locator(".qp-firm-logo img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(
    400,
  );
  expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  const qr = await page.locator(".qp-print .fq-qr").boundingBox();
  expect(qr!.width).toBeGreaterThanOrEqual((8 * 96) / 2.54);
  await page.screenshot({ path: info.outputPath("qr-afisi-logo-baski.png") });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("iki firmalı yetkili: logo seçili firmaya gider; yetkisiz firmaya yükleme ve seçim denenmez", async ({
  page,
}) => {
  const mock = await mockFirms(page, { visibleTo: [F.aksoy, F.nova] });
  await page.goto(`/qr-afisi?firma=${F.nova}`);
  await expect(preview(page, "Nova Yazılım")).toBeVisible();
  await uploadLogo(page, [255, 159, 10]);
  expect(mock.uploads.every((u) => u.path.startsWith(`${F.nova}/`))).toBe(true);
  expect(mock.rpc.filter((c) => c.fn === "set_firm_logo").map((c) => c.body.p_firm_id)).toEqual([F.nova]);
  expect(mock.firms.find((f) => f.id === F.aksoy)!.logo_path).toBeNull();

  // Yetkisiz firma adreste olsa da ilk firmaya düşer; Doğa'ya hiçbir yazma gitmez
  await page.goto(`/qr-afisi?firma=${F.doga}`);
  await expect(preview(page, "Aksoy Lojistik")).toBeVisible();
  await uploadLogo(page, [255, 159, 10]);
  const targets = [
    ...mock.uploads.map((u) => u.path.split("/")[0]),
    ...mock.rpc.map((c) => c.body.p_firm_id),
  ];
  expect(targets).not.toContain(F.doga);
  expect(mock.firms.find((f) => f.id === F.aksoy)!.logo_path).toMatch(new RegExp(`^${F.aksoy}/`));
});

test("sunucu reddederse (yetki) anlaşılır hata", async ({ page }) => {
  const mock = await mockFirms(page, { visibleTo: [F.aksoy] });
  await page.route(`${SUPABASE_RPC}/set_firm_logo`, (route) =>
    route.fulfill({
      status: 403,
      json: { code: "42501", message: "Bu firmanın logosunu değiştirme yetkin yok" },
    }),
  );
  await page.goto("/qr-afisi");
  const logo = logoRegion(page);
  const chooser = page.waitForEvent("filechooser");
  await logo.getByRole("button", { name: "Logo seç" }).click();
  await (
    await chooser
  ).setFiles({ name: "logo.png", mimeType: "image/png", buffer: logoPng([255, 159, 10]) });
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("alert")).toHaveText("Bu firmanın logosunu değiştirme yetkin yok.");
  expect(mock.firms.find((f) => f.id === F.aksoy)!.logo_path).toBeNull();
});

test("co-branding kapalı: logo bölümü yok, afişte firma logosu çizilmez", async ({ page }) => {
  const flipped = { count: 0 };
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/("?coBranding"?\s*:\s*)(!0|true)\b/g, (_m, key) => {
      flipped.count++;
      return `${key}!1`;
    });
    await route.fulfill({ response, body });
  });
  const mock = await mockFirms(page, { visibleTo: [F.aksoy] });
  mock.firms.find((f) => f.id === F.aksoy)!.logo_path = `${F.aksoy}/0123456789abcdef0123456789abcdef`;
  await page.goto("/qr-afisi");
  await expect(preview(page, "Aksoy Lojistik")).toContainText("7Q4-X9M");
  expect(flipped.count).toBeGreaterThan(0);
  await expect(logoRegion(page)).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Aksoy Lojistik logosu" })).toHaveCount(0);
});
