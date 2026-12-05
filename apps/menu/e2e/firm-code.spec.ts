import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { FIRM, QR, SUPABASE, expect, test } from "./fixtures.ts";

// Firma koduyla giriş (#77): QR okut ekranındaki alan ve `/k/<kod>`. Sunucu taklidi: `firm_code_login`
// normalize edilmiş kodu bekler (istemci normalize eder; sunucu da eder). Diğer RPC'ler fixtures.ts'te.

type Codes = { active: string; inactive?: string };

async function mockCodes(page: Page, codes: Codes = { active: "7Q4X9M", inactive: "D3N1Z0" }) {
  const calls: string[] = [];
  const state = { codes, lockedFor: 0 };
  await page.route(`${SUPABASE}/rest/v1/rpc/firm_code_login`, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fulfill({ status: 405, body: "" });
    const { p_code } = req.postDataJSON() as { p_code: string };
    calls.push(p_code);
    const json = (body: unknown) => route.fulfill({ json: body });
    if (state.lockedFor) return json({ ok: false, error: "locked", retry_after: state.lockedFor });
    if (p_code === state.codes.active) return json({ ok: true, slug: FIRM.slug, qr_token: QR });
    if (p_code === state.codes.inactive)
      return json({ ok: false, error: "inactive", firm: { name: "Deniz Tekstil" } });
    return json({ ok: false, error: "invalid" });
  });
  return { calls, state };
}

const codeField = (page: Page) => page.getByRole("textbox", { name: "Firma kodu" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("QR okut ekranında firma kodu alanı: büyük, etiketli, erişilebilir; 390 px'te taşmaz", async ({
  page,
}) => {
  await mockCodes(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "QR kodunu okut" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Firma kodunu gir" })).toBeVisible();
  const field = codeField(page);
  await expect(field).toHaveAttribute("inputmode", "text");
  await expect(field).toHaveAttribute("autocapitalize", "characters");
  await expect(field).toHaveAttribute("autocomplete", "off");
  const box = await field.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(56);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

for (const [label, typed] of [
  ["tireli", "7Q4-X9M"],
  ["tiresiz", "7Q4X9M"],
  ["küçük harf ve boşluk", "7q4 x9m"],
] as const) {
  test(`kod elle yazılınca (${label}) firmanın giriş ekranı açılır`, async ({ page }) => {
    const mock = await mockCodes(page);
    await page.goto("/");
    await codeField(page).pressSequentially(typed);
    // Yazarken büyük harf ve otomatik tire
    await expect(codeField(page)).toHaveValue("7Q4-X9M");
    await page.getByRole("button", { name: "Devam et" }).click();
    await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}$`)); // QR token giriş ekranında adresten silinir
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(page.getByLabel("Soyad")).toBeVisible();
    expect(mock.calls).toEqual(["7Q4X9M"]);
  });
}

test("O ve I yazılsa da 0 ve 1 olarak gönderilir", async ({ page }) => {
  const mock = await mockCodes(page, { active: "D3N1Z0" });
  await page.goto("/");
  await codeField(page).fill("d3n-iz0");
  await codeField(page).press("Enter");
  await expect(page.getByLabel("Soyad")).toBeVisible();
  expect(mock.calls).toEqual(["D3N1Z0"]);
});

test("biçimsiz kod sunucuya gitmez; geçersiz, pasif ve kilit mesajları duyurulur", async ({ page }) => {
  const mock = await mockCodes(page);
  await page.goto("/");
  const field = codeField(page);
  const submit = page.getByRole("button", { name: "Devam et" });

  await field.fill("7Q4");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Firma kodu 6 haneli olmalı (ör. 7Q4-X9M).");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  expect(mock.calls).toEqual([]);

  await field.fill("ZZZ-ZZZ");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Bu firma kodu bulunamadı. Afişteki kodu kontrol et; QR yenilendiyse kod da değişmiştir.",
  );
  await expect(page).toHaveURL(/\/$/);

  await field.fill("D3N-1Z0");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("Deniz Tekstil için menü şu an kapalı");

  mock.state.lockedFor = 125;
  await field.fill("7Q4-X9M");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Şu an çok fazla deneme yapılıyor. 2:05 sonra tekrar dene.",
  );
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("doğrudan bağlantı /k/<kod>: tireli ya da küçük harfle giriş ekranına götürür", async ({ page }) => {
  const mock = await mockCodes(page);
  await page.goto("/k/7q4-x9m");
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}$`));
  await expect(page.getByLabel("Soyad")).toBeVisible();
  await page.goto("/k/7Q4X9M");
  await expect(page.getByLabel("Soyad")).toBeVisible();
  expect(mock.calls).toEqual(["7Q4X9M", "7Q4X9M"]);
});

test("QR yenilenince eski kod geçersiz ekranına düşer; yeni kod çalışır", async ({ page }) => {
  const mock = await mockCodes(page);
  await page.goto("/k/7Q4-X9M");
  await expect(page.getByLabel("Soyad")).toBeVisible();

  // Catering QR'ı yeniledi: eski kod artık geçersiz
  mock.state.codes = { active: "K2P8RT" };
  await page.goto("/k/7Q4-X9M");
  await expect(page.getByRole("heading", { level: 1, name: "Bu firma kodu geçersiz" })).toBeVisible();
  await expect(page.getByText("Kod yenilenmiş ya da yanlış yazılmış olabilir.")).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // "Kodu yeniden gir" → QR okut ekranı; yeni kodla giriş
  await page.getByRole("link", { name: "Kodu yeniden gir" }).click();
  await codeField(page).fill("k2p8rt");
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByLabel("Soyad")).toBeVisible();
});

test("biçimsiz /k/ bağlantısı istek atmadan geçersiz; pasif firma açıklanır", async ({ page }) => {
  const mock = await mockCodes(page);
  await page.goto("/k/abc");
  await expect(page.getByRole("heading", { level: 1, name: "Bu firma kodu geçersiz" })).toBeVisible();
  expect(mock.calls).toEqual([]);
  await page.goto("/k/D3N1Z0");
  await expect(
    page.getByRole("heading", { level: 1, name: "Deniz Tekstil için menü şu an kapalı" }),
  ).toBeVisible();
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockCodes(page);
  await page.goto("/");
  await codeField(page).fill("7Q4");
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.screenshot({ path: info.outputPath("firma-kodu.png"), fullPage: true });
  await page.goto("/k/ZZZZZZ");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.screenshot({ path: info.outputPath("firma-kodu-gecersiz.png"), fullPage: true });
});
