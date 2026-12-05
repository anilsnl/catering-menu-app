import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Locator, Page } from "@playwright/test";
import { expect, signInAs, test } from "./fixtures.ts";
import { F, MENU_HOST, QR_AKSOY, logoPng, mockFirms, pngSize } from "./firmsMock.ts";
import { isWebp, withoutWebpEncoder } from "./images.ts";

// Catering Firmalar & QR ekranı (#15) ve afiş (#15 + #77). Sunucu taklidi: firmsMock.ts.

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 720;
const list = (page: Page) => page.getByRole("region", { name: "Firma listesi" });
const row = (page: Page, name: string) => list(page).getByRole("button", { name: new RegExp(`^${name}`) });
/** Detay: masaüstünde sağdaki bölüm, telefonda alt sayfa. */
const detail = (page: Page, name: string) =>
  isMobile(page)
    ? page.getByRole("dialog", { name })
    : page.getByRole("complementary", { name: "Firma detayı" });

async function open(page: Page, name: string) {
  await row(page, name).click();
  const d = detail(page, name);
  await expect(d.getByRole("heading", { name })).toBeVisible();
  return d;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

test("liste: paket, kontenjan, durum; detayda QR, adres ve kod; erişilebilir, 390 px'te taşmaz", async ({
  page,
}) => {
  await mockFirms(page);
  await page.goto("/firmalar");
  await expect(page.getByRole("heading", { level: 1, name: "Firmalar & QR" })).toBeVisible();
  await expect(page.getByText("3 firma · 370 kişilik kontenjan")).toBeVisible();
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  await expect(row(page, "Aksoy Lojistik")).toContainText("Standart · /aksoy-lojistik");
  await expect(row(page, "Aksoy Lojistik")).toContainText("184 / 200 kişi");
  await expect(row(page, "Aksoy Lojistik")).toContainText("Aktif");
  // Pasif firmanın aktif çalışanı firm_participation'da yok: ayrıca sayılır
  await expect(row(page, "Doğa Ambalaj")).toContainText("3 / 100 kişi");
  await expect(row(page, "Doğa Ambalaj")).toContainText("Pasif");

  const d = await open(page, "Aksoy Lojistik");
  await expect(d.getByRole("img", { name: "Aksoy Lojistik QR kodu" }).locator("svg")).toBeVisible();
  await expect(d.getByText(`${MENU_HOST}/aksoy-lojistik?q=…`)).toBeVisible();
  await expect(d.getByText("7Q4-X9M")).toBeVisible();
  await expect(d.getByRole("button", { name: "PNG indir" })).toBeVisible();
  await expect(d.getByRole("button", { name: "A4 afiş" })).toBeVisible();
  await expect(d.getByLabel("Kapanış saati")).toHaveValue("");
  await expect(d.getByText("Boşsa varsayılan: 10:30 (Ayarlar)")).toBeVisible();
  await expect(d.getByLabel("Teslim saati")).toHaveValue("12:00");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("kontenjan aktif çalışanın altına indirilemez: uyarı ve engel; geçerli değer kaydedilir", async ({
  page,
}) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  const quota = d.getByLabel("Kontenjan");
  await expect(d.getByText("Şu an 184 aktif çalışan var; kontenjan bunun altına inemez.")).toBeVisible();

  await quota.fill("150");
  await d.getByRole("button", { name: "Kaydet" }).click();
  await expect(d.getByRole("alert")).toHaveText(
    "Kontenjan 184 aktif çalışanın altına inemez. Önce çalışanları pasife al.",
  );
  await expect(quota).toBeFocused();
  await expect(quota).toHaveAttribute("aria-invalid", "true");
  expect(mock.writes).toEqual([]);

  await quota.fill("210");
  await d.getByLabel("Kapanış saati").fill("10:45");
  await d.getByRole("button", { name: "Kaydet" }).click();
  await expect(d.getByRole("status").filter({ hasText: "Aksoy Lojistik kaydedildi." })).toBeVisible();
  expect(mock.writes).toEqual([
    {
      method: "PATCH",
      id: F.aksoy,
      body: {
        name: "Aksoy Lojistik",
        package_id: expect.any(String),
        quota: 210,
        cutoff_time: "10:45",
        delivery_time: "12:00",
        is_active: true,
      },
    },
  ]);
  await expect(row(page, "Aksoy Lojistik")).toContainText("184 / 210 kişi");
});

test("sunucu kontenjan tabanını da uygular (bu arada çalışan eklendiyse): ipucu sözlükten", async ({
  page,
}) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Nova Yazılım");
  // Ekran 62 aktif çalışan biliyor; bu arada yetkili 3 kişi daha ekledi
  mock.serverActive[F.nova] = 65;
  await d.getByLabel("Kontenjan").fill("63");
  await d.getByRole("button", { name: "Kaydet" }).click();
  await expect(d.getByRole("alert")).toHaveText("Kontenjan aktif çalışan sayısının altına inemez.");
  expect(mock.writes).toHaveLength(1);
});

test("yeni firma: adres addan türer, kaydedilince QR ve firma kodu görünür", async ({ page }) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  await page.getByRole("button", { name: "Yeni firma" }).click();
  const d = isMobile(page)
    ? page.getByRole("dialog", { name: "Yeni firma" })
    : page.getByRole("complementary", { name: "Firma detayı" });
  await d.getByLabel("Firma adı").fill("Çağdaş Gıda İnşaat");
  await expect(d.getByLabel("Adres")).toHaveValue("cagdas-gida-insaat");
  await d.getByRole("button", { name: "Firmayı ekle" }).click();
  await expect(d.getByRole("alert").first()).toBeVisible(); // paket seçilmedi
  await expect(d.getByLabel("Paket")).toBeFocused();
  await d.getByLabel("Paket").selectOption({ label: "Premium" });
  await d.getByLabel("Kontenjan").fill("40");
  await d.getByRole("button", { name: "Firmayı ekle" }).click();

  const created = isMobile(page) ? page.getByRole("dialog", { name: "Çağdaş Gıda İnşaat" }) : d;
  await expect(created.getByRole("status").filter({ hasText: "Çağdaş Gıda İnşaat eklendi" })).toBeVisible();
  await expect(created.getByText("K2P-8RT")).toBeVisible();
  await expect(created.getByRole("img", { name: "Çağdaş Gıda İnşaat QR kodu" })).toBeVisible();
  expect(mock.writes[0]).toMatchObject({
    method: "POST",
    body: { name: "Çağdaş Gıda İnşaat", slug: "cagdas-gida-insaat", quota: 40, cutoff_time: null },
  });
  expect(mock.writes[0]?.body).not.toHaveProperty("short_code");
  expect(mock.writes[0]?.body).not.toHaveProperty("qr_token");
});

// ---------------------------------------------------------------------------
// Address lock (#99): printed QR codes point to /<slug>, so it is set once
// ---------------------------------------------------------------------------

const LOCKED_NOTE = "Basılı QR kodları ve afişler bu adrese bağlı; bu yüzden ilk kayıttan sonra değişmez.";

/** The detail panel of a new firm: the side panel on desktop, the sheet on a phone. */
const newFirmPanel = (page: Page) =>
  isMobile(page)
    ? page.getByRole("dialog", { name: "Yeni firma" })
    : page.getByRole("complementary", { name: "Firma detayı" });

/** The address is shown as plain text with the reason it is locked, never as a field. */
async function expectLockedAddress(scope: Locator, slug: string) {
  await expect(scope.getByRole("textbox", { name: "Adres" })).toHaveCount(0);
  const address = scope.getByRole("group", { name: "Adres" });
  await expect(address.getByText(`${MENU_HOST}/${slug}`, { exact: true })).toBeVisible();
  await expect(address.getByText(LOCKED_NOTE)).toBeVisible();
}

test("address is editable while a firm is created, then read-only", async ({ page }) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  await page.getByRole("button", { name: "Yeni firma" }).click();
  const d = newFirmPanel(page);
  await d.getByLabel("Firma adı").fill("Kuzey Mimarlık");
  const address = d.getByRole("textbox", { name: "Adres" });
  await expect(address).toBeEditable();
  await expect(address).toHaveValue("kuzey-mimarlik");
  await expect(address).toHaveAccessibleDescription(
    `${MENU_HOST}/kuzey-mimarlik · Kaydettikten sonra değiştirilemez.`,
  );
  await address.fill("kuzey");
  await d.getByLabel("Paket").selectOption({ label: "Premium" });
  await d.getByLabel("Kontenjan").fill("25");
  await d.getByRole("button", { name: "Firmayı ekle" }).click();

  const created = isMobile(page) ? page.getByRole("dialog", { name: "Kuzey Mimarlık" }) : d;
  await expect(created.getByRole("status").filter({ hasText: "Kuzey Mimarlık eklendi" })).toBeVisible();
  expect(mock.writes).toEqual([
    { method: "POST", id: null, body: expect.objectContaining({ name: "Kuzey Mimarlık", slug: "kuzey" }) },
  ]);
  await expectLockedAddress(created, "kuzey");
});

test("address of an existing firm is read-only and never sent on save", async ({ page }) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  await expectLockedAddress(d, "aksoy-lojistik");
  // The old advice to reprint posters after changing the address no longer applies
  await expect(d.getByText("afişi yeniden bas")).toHaveCount(0);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Renaming keeps the address: the PATCH body carries every field except the slug
  await d.getByLabel("Firma adı").fill("Aksoy Lojistik Grup");
  await d.getByRole("button", { name: "Kaydet" }).click();
  await expect(d.getByRole("status").filter({ hasText: "Aksoy Lojistik Grup kaydedildi." })).toBeVisible();
  expect(mock.writes).toEqual([
    {
      method: "PATCH",
      id: F.aksoy,
      body: {
        name: "Aksoy Lojistik Grup",
        package_id: expect.any(String),
        quota: 200,
        cutoff_time: null,
        delivery_time: "12:00",
        is_active: true,
      },
    },
  ]);
  await expectLockedAddress(d, "aksoy-lojistik");
  if (isMobile(page)) await page.keyboard.press("Escape");
  await expect(row(page, "Aksoy Lojistik Grup")).toContainText("Standart · /aksoy-lojistik");
});

test("screenshots: address field of a new firm and the locked address of an existing one", async ({
  page,
}, info) => {
  await mockFirms(page);
  await page.goto("/firmalar");
  await page.getByRole("button", { name: "Yeni firma" }).click();
  const d = newFirmPanel(page);
  await d.getByLabel("Firma adı").fill("Kuzey Mimarlık");
  await d.getByRole("textbox", { name: "Adres" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("address-new-firm.png") });

  if (isMobile(page)) await page.keyboard.press("Escape");
  const existing = await open(page, "Aksoy Lojistik");
  const locked = existing.getByRole("group", { name: "Adres" });
  await locked.scrollIntoViewIfNeeded();
  await expect(locked.getByText(LOCKED_NOTE)).toBeVisible();
  await page.screenshot({ path: info.outputPath("address-locked.png") });
});

test("adres kopyalanır (QR token dahil) ve duyurulur; PNG indirilir", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  await d.getByRole("button", { name: "Giriş adresini kopyala" }).click();
  await expect(d.getByRole("status").filter({ hasText: "Giriş adresi kopyalandı." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `https://${MENU_HOST}/aksoy-lojistik?q=${QR_AKSOY}`,
  );

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    d.getByRole("button", { name: "PNG indir" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("aksoy-lojistik-qr.png");
  const path = await download.path();
  const { readFileSync } = await import("node:fs");
  const png = readFileSync(path);
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  const width = png.readUInt32BE(16);
  expect(width).toBe(png.readUInt32BE(20));
  expect(width).toBeGreaterThanOrEqual(1000);
});

test("QR'ı yenile: onay, yeni kod; eski kod ekrandan kalkar ve duyurulur", async ({ page }) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  await d.getByRole("button", { name: "QR'ı yenile" }).click();
  const confirm = page.getByRole("dialog", { name: "QR yenilensin mi?" });
  await expect(confirm).toContainText("7Q4-X9M kodu hemen geçersiz olur");
  await expect(confirm.getByRole("button", { name: "Vazgeç" })).toBeFocused();
  await confirm.getByRole("button", { name: "Vazgeç" }).click();
  expect(mock.rotations).toEqual([]);

  await d.getByRole("button", { name: "QR'ı yenile" }).click();
  await confirm.getByRole("button", { name: "QR'ı yenile" }).click();
  await expect(confirm).toBeHidden();
  const newCode = mock.firms.find((f) => f.id === F.aksoy)!.short_code;
  const shown = `${newCode.slice(0, 3)}-${newCode.slice(3)}`;
  await expect(d.getByRole("status")).toContainText(
    `Yeni firma kodu ${shown}; eski QR ve 7Q4-X9M artık geçersiz`,
  );
  await expect(d.getByText(shown, { exact: true })).toBeVisible();
  await expect(d.getByText("7Q4-X9M", { exact: true })).toHaveCount(0);
  expect(mock.rotations).toEqual([F.aksoy]);
});

test("firma yetkilileri: durum, Yöneticiler bağlantısı ve ortak ekleme formu", async ({ page }) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  let d = await open(page, "Nova Yazılım");
  const admins = d.getByRole("region", { name: "Firma yetkilileri" });
  await expect(admins.getByRole("listitem")).toHaveCount(1);
  await expect(admins.getByRole("listitem").first()).toContainText("Kerem Tan");
  await expect(admins.getByRole("listitem").first()).toContainText("Davet bekliyor");
  await expect(admins.getByRole("link", { name: "Yöneticiler'de aç" })).toHaveAttribute(
    "href",
    `/yoneticiler?firma=${F.nova}`,
  );

  await admins.getByRole("button", { name: "Yetkili ekle" }).click();
  const form = page.getByRole("dialog", { name: "Firma yetkilisi ekle" });
  await expect(form.getByLabel("Firma")).toHaveValue(F.nova);
  await form.getByLabel("E-posta").fill("yeni@nova.test");
  await form.getByLabel("Ad soyad").fill("Yeni Yetkili");
  await form.getByRole("button", { name: "Ekle" }).click();
  await expect(form).toBeHidden();
  d = detail(page, "Nova Yazılım");
  await expect(d.getByRole("status")).toContainText("Davet gönderildi: yeni@nova.test");
  expect(mock.rpc.filter((c) => c.fn === "grant_admin")[0]?.body).toMatchObject({
    p_email: "yeni@nova.test",
    p_role: "firm_admin",
    p_firm_id: F.nova,
  });
});

test("A4 afiş: dil seçilir, yazdırma önizlemesi tek sayfa ve QR ≥ 8 cm", async ({ page }, info) => {
  await mockFirms(page);
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  await d.getByRole("button", { name: "A4 afiş" }).click();
  const panel = page.getByRole("dialog", { name: "A4 afiş · Aksoy Lojistik" });
  const preview = panel.getByRole("figure", { name: "Aksoy Lojistik afiş önizlemesi" });
  await expect(preview).toContainText("Aksoy Lojistik çalışanları için");
  await expect(preview).toContainText("QR okutamıyor musun?");
  await expect(preview).toContainText(MENU_HOST);
  await expect(preview).toContainText("7Q4-X9M");
  await expect(
    preview.getByRole("img", { name: "Aksoy Lojistik menü QR kodu" }).locator("svg"),
  ).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.screenshot({ path: info.outputPath("afis-panel.png"), fullPage: !isMobile(page) });

  await panel.getByRole("group", { name: "Afiş dili" }).getByRole("radio", { name: "English" }).check();
  await expect(preview).toContainText("For Aksoy Lojistik employees");
  await expect(preview).toContainText("Can't scan the QR code?");
  // Arayüz dili değişmez
  await expect(panel.getByRole("button", { name: "Yazdır / PDF olarak kaydet" })).toBeVisible();

  await page.emulateMedia({ media: "print" });
  const sheet = page.locator(".qp-print .qp-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.locator("#root")).toBeHidden();
  const qr = await page.locator(".qp-print .fq-qr").boundingBox();
  const cm = 96 / 2.54;
  expect(qr!.width).toBeGreaterThanOrEqual(8 * cm);
  const box = await sheet.boundingBox();
  expect(box!.height).toBeLessThanOrEqual((297 / 10) * cm);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockFirms(page);
  await page.goto("/firmalar");
  await expect(row(page, "Aksoy Lojistik")).toBeVisible();
  if (isMobile(page)) {
    await page.screenshot({ path: info.outputPath("firmalar.png"), fullPage: true });
    await open(page, "Aksoy Lojistik");
    await expect(page.locator(".fm-qr svg")).toBeVisible();
    await page.screenshot({ path: info.outputPath("firma-detay.png") });
  } else {
    await expect(page.locator(".fm-qr svg")).toBeVisible();
    await page.screenshot({ path: info.outputPath("firmalar.png"), fullPage: true });
  }
});

// ---------------------------------------------------------------------------
// Firma logosu (#23)
// ---------------------------------------------------------------------------

const NAVY: [number, number, number] = [16, 32, 96];
const ORANGE: [number, number, number] = [255, 159, 10];

/** Detaydaki logo bölümü; dosya "Logo seç" ile (gizli dosya alanı) seçilir. */
async function chooseLogo(page: Page, name: string, file: Buffer, button = "Logo seç") {
  const d = await open(page, name);
  const logo = d.getByRole("region", { name: "Firma logosu" });
  await logo.scrollIntoViewIfNeeded();
  const chooser = page.waitForEvent("filechooser");
  await logo.getByRole("button", { name: button }).click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: file });
  return logo;
}

test("logo: önizleme (menü ve afiş), firmanın klasörüne WebP 400 px, set_firm_logo; afişte görünür", async ({
  page,
}) => {
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const logo = await chooseLogo(page, "Aksoy Lojistik", logoPng(ORANGE));
  await expect(logo.getByRole("figure").first()).toContainText("Aksoy Lojistik için");
  await expect(logo.getByRole("img", { name: "Aksoy Lojistik logosu" })).toHaveAttribute(
    "src",
    /^data:image\/png/,
  );
  // Saydam turuncu çizim koyu ekranda okunur, beyaz kâğıtta 3:1'in altında: afişte koyu kapsül
  await expect(logo.getByText("Açık zeminde okunması için afişte koyu bir kapsül")).toBeVisible();
  await expect(logo.getByRole("radio", { name: "Olduğu gibi" })).toBeChecked();
  expect(mock.uploads).toEqual([]);

  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");
  await expect(logo.getByRole("button", { name: "Logoyu değiştir" })).toBeFocused();

  // Tek boyut (400), gerçek WebP, ham gövde ve immutable önbellek; anahtar <firma>/<hash>_dark
  expect(mock.uploads).toHaveLength(1);
  const up = mock.uploads[0]!;
  expect(up.path).toMatch(new RegExp(`^${F.aksoy}/[0-9a-f]{32}_dark/400\\.webp$`));
  expect(up.contentType).toBe("image/webp");
  expect(up.cacheControl).toBe("public, max-age=31536000, immutable");
  expect(isWebp(up.body)).toBe(true);
  expect(up.body.length).toBeLessThanOrEqual(30_000);
  const key = up.path.replace(/\/400\.webp$/, "");
  expect(mock.rpc.filter((c) => c.fn === "set_firm_logo").map((c) => c.body)).toEqual([
    { p_firm_id: F.aksoy, p_key: key },
  ]);
  expect(mock.firms.find((f) => f.id === F.aksoy)!.logo_path).toBe(key);
  await expect(logo.getByRole("img", { name: "Aksoy Lojistik logosu" })).toHaveAttribute(
    "src",
    new RegExp(`/storage/v1/object/public/firm-logos/${key}/400\\.webp$`),
  );
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Afiş: firma logosu firma satırının üstünde, koyu kapsülde; tek sayfa, QR ≥ 8 cm
  if (isMobile(page)) await page.keyboard.press("Escape");
  await open(page, "Aksoy Lojistik");
  await detail(page, "Aksoy Lojistik").getByRole("button", { name: "A4 afiş" }).click();
  const panel = page.getByRole("dialog", { name: "A4 afiş · Aksoy Lojistik" });
  const posterLogo = panel.getByRole("img", { name: "Aksoy Lojistik logosu" });
  await expect(posterLogo).toHaveAttribute("src", new RegExp(`${key}/400\\.webp$`));
  await expect.poll(() => posterLogo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(400);
  await expect(panel.locator(".qp-firm-logo--dark")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const sheet = page.locator(".qp-print .qp-sheet");
  await expect(sheet.locator(".qp-firm-logo img")).toBeVisible();
  // Sayfa taşmaz: içerik kâğıda sığar (taşan kısım kesilirdi)
  expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  const qr = await page.locator(".qp-print .fq-qr").boundingBox();
  expect(qr!.width).toBeGreaterThanOrEqual((8 * 96) / 2.54);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("logo: WebP üretemeyen tarayıcıda PNG yedeği; kare biçim; koyu çizim açık kapsül anahtarı", async ({
  page,
}) => {
  await withoutWebpEncoder(page);
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const logo = await chooseLogo(page, "Nova Yazılım", logoPng(NAVY));
  await expect(logo.getByText("Koyu zeminde okunması için menüde açık bir kapsül")).toBeVisible();
  await logo.getByRole("radio", { name: "Kare" }).check();
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");

  const up = mock.uploads[0]!;
  expect(up.path).toMatch(new RegExp(`^${F.nova}/[0-9a-f]{32}_light-png/400\\.png$`));
  expect(up.contentType).toBe("image/png");
  expect(up.body.subarray(1, 4).toString()).toBe("PNG");
  expect(pngSize(up.body)).toEqual({ width: 400, height: 400 });
  expect(mock.rpc.find((c) => c.fn === "set_firm_logo")?.body).toEqual({
    p_firm_id: F.nova,
    p_key: up.path.replace(/\/400\.png$/, ""),
  });
});

test("logo: serbest oran korunur; kendi zemini olan (opak) logoya kapsül gerekmez", async ({ page }) => {
  await withoutWebpEncoder(page);
  const mock = await mockFirms(page);
  await page.goto("/firmalar");
  const logo = await chooseLogo(
    page,
    "Aksoy Lojistik",
    logoPng(NAVY, { w: 600, h: 200, ground: [255, 255, 255] }),
  );
  await expect(logo.getByText(/kapsül/)).toHaveCount(0);
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");
  const up = mock.uploads[0]!;
  expect(up.path).toMatch(new RegExp(`^${F.aksoy}/[0-9a-f]{32}-png/400\\.png$`));
  expect(pngSize(up.body)).toEqual({ width: 400, height: 133 });
});

test("logo kaldırılır: set_firm_logo(null), rozet metinle; vazgeçince hiçbir şey yüklenmez", async ({
  page,
}) => {
  const mock = await mockFirms(page);
  const aksoy = mock.firms.find((f) => f.id === F.aksoy)!;
  aksoy.logo_path = `${F.aksoy}/0123456789abcdef0123456789abcdef`;
  await page.goto("/firmalar");
  const d = await open(page, "Aksoy Lojistik");
  const logo = d.getByRole("region", { name: "Firma logosu" });
  await expect(logo.getByRole("img", { name: "Aksoy Lojistik logosu" })).toHaveAttribute(
    "src",
    new RegExp(`/firm-logos/${aksoy.logo_path}/400\\.webp$`),
  );

  // Değiştir → vazgeç: yükleme yok, kayıtlı logo yerinde, odak "Logoyu değiştir"de
  const chooser = page.waitForEvent("filechooser");
  await logo.getByRole("button", { name: "Logoyu değiştir" }).click();
  await (await chooser).setFiles({ name: "yeni.png", mimeType: "image/png", buffer: logoPng(ORANGE) });
  await logo.getByRole("button", { name: "Vazgeç" }).click();
  await expect(logo.getByRole("button", { name: "Logoyu değiştir" })).toBeFocused();
  expect(mock.uploads).toEqual([]);

  await logo.getByRole("button", { name: "Logoyu kaldır" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaldırıldı. Menüde firma adı yazıyla görünür.");
  expect(mock.rpc.filter((c) => c.fn === "set_firm_logo").map((c) => c.body)).toEqual([
    { p_firm_id: F.aksoy, p_key: null },
  ]);
  expect(aksoy.logo_path).toBeNull();
  await expect(logo.getByRole("img")).toHaveCount(0);
  await expect(logo.getByRole("figure")).toHaveText(/Aksoy Lojistik için/);
  await expect(logo.getByText("Logo yok: menüde firma adı yazıyla görünür.")).toBeVisible();
  await expect(logo.getByRole("button", { name: "Logo seç" })).toBeFocused();
});

test("logo: yükleme reddedilirse anlaşılır hata, logo seçilmez; görsel olmayan dosya reddedilir", async ({
  page,
}) => {
  const mock = await mockFirms(page);
  mock.failUpload = true;
  await page.goto("/firmalar");
  const logo = await chooseLogo(page, "Aksoy Lojistik", logoPng(ORANGE));
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("alert")).toHaveText("Görsel yüklenemedi. Tekrar dene.");
  expect(mock.rpc.filter((c) => c.fn === "set_firm_logo")).toEqual([]);
  // Seçim kaybolmaz: tekrar denenebilir
  mock.failUpload = false;
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");

  const chooser = page.waitForEvent("filechooser");
  await logo.getByRole("button", { name: "Logoyu değiştir" }).click();
  await (
    await chooser
  ).setFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(logo.getByRole("alert")).toHaveText("Bu dosya açılamadı. JPG, PNG ya da WebP görsel seç.");
});

test("logo bölümü ekran görüntüsü (gözle kontrol için)", async ({ page }, info) => {
  await mockFirms(page);
  await page.goto("/firmalar");
  const logo = await chooseLogo(page, "Aksoy Lojistik", logoPng(NAVY));
  await expect(logo.getByRole("button", { name: "Logoyu kaydet" })).toBeVisible();
  await logo.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("firma-logo-secildi.png") });
  await logo.getByRole("button", { name: "Logoyu kaydet" }).click();
  await expect(logo.getByRole("status")).toHaveText("Logo kaydedildi. Menüde ve afişte görünür.");
  await page.screenshot({ path: info.outputPath("firma-logo-kayitli.png") });
});
