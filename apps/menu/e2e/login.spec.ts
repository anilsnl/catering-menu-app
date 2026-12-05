import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import { FIRM, QR, expect, test } from "./fixtures.ts";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

const openFromQr = (page: import("@playwright/test").Page) => page.goto(`/${FIRM.slug}?q=${QR}`);

test("QR'dan açılış: firma rozeti, erişilebilir form, QR adresten silinir", async ({ page }) => {
  await openFromQr(page);
  await expect(page.getByText(FIRM.name)).toBeVisible();
  await expect(page.getByRole("img", { name: "Doğrulanmış firma" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}$`));
  // Ekran okuyucu: alanlar etiketleriyle bulunur
  await expect(page.getByLabel("Soyad")).toBeVisible();
  await expect(page.getByLabel("Telefonunun son 4 hanesi")).toHaveAttribute("inputmode", "numeric");
  await expect(page.getByRole("switch", { name: "Bu cihazda beni hatırla" })).not.toBeChecked();
  await expect(page.getByRole("link", { name: "KVKK Aydınlatma Metni" })).toHaveAttribute(
    "href",
    "https://ornek.test/kvkk",
  );
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("sayfa yenilenince QR yeniden istenmez", async ({ page, mock }) => {
  await openFromQr(page);
  await expect(page.getByText(FIRM.name)).toBeVisible();
  await page.reload();
  await expect(page.getByText(FIRM.name)).toBeVisible();
  expect(mock.calls.filter((c) => c.fn === "firm_login_info").every((c) => c.args.p_qr_token === QR)).toBe(
    true,
  );
});

test("RPC isteği publishable key'i yalnızca apikey başlığında taşır", async ({ page, mock }) => {
  await openFromQr(page);
  await expect(page.getByText(FIRM.name)).toBeVisible();
  const call = mock.calls.find((c) => c.fn === "firm_login_info")!;
  expect(call.headers["apikey"]).toMatch(/^sb_publishable_/);
  expect(call.headers["authorization"]).toBeUndefined();
});

test("yanlış QR ve pasif firma açıklayıcı ekran gösterir", async ({ page, mock }) => {
  await page.goto(`/${FIRM.slug}?q=yanlis`);
  await expect(page.getByRole("heading", { name: "Bu QR kodu geçersiz" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  mock.firmInactive = true;
  await openFromQr(page);
  await expect(page.getByRole("heading", { name: `${FIRM.name} için menü şu an kapalı` })).toBeVisible();
});

test("4521 yapıştırılınca dört kutu dolar", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openFromQr(page);
  const digits = page.getByLabel("Telefonunun son 4 hanesi");
  await page.evaluate(() => navigator.clipboard.writeText("4521"));
  await digits.focus();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(digits).toHaveValue("4521");
  await expect(page.locator(".cma-digits__box")).toHaveText(["4", "5", "2", "1"]);
});

test("yanlış bilgi tek mesaj; doğru bilgiyle menüye geçilir ve oturum sekmede tutulur", async ({ page }) => {
  await openFromQr(page);
  const submit = page.getByRole("button", { name: "Devam et" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("1111");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Soyad ya da son 4 hane eşleşmedi. Bilgilerini kontrol et.",
  );

  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  await submit.click();
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}/menu$`));
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  // "Beni hatırla" kapalı: sekme deposu
  expect(
    await page.evaluate(
      (s) => [sessionStorage.getItem(`cma.session.${s}`) !== null, localStorage.getItem(`cma.session.${s}`)],
      FIRM.slug,
    ),
  ).toEqual([true, null]);
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("beni hatırla: oturum kalıcı depoda; çıkış sunucuda ve cihazda siler", async ({ page, mock }) => {
  await openFromQr(page);
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  await page.getByRole("switch", { name: "Bu cihazda beni hatırla" }).check();
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page).toHaveURL(/\/menu$/);
  expect(mock.calls.find((c) => c.fn === "employee_login")?.args.p_remember).toBe(true);
  expect(await page.evaluate((s) => localStorage.getItem(`cma.session.${s}`) !== null, FIRM.slug)).toBe(true);

  await page.getByRole("button", { name: "Hesap: Ayşe" }).click();
  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}$`));
  expect(mock.calls.some((c) => c.fn === "employee_logout" && c.args.p_token === "oturum-token")).toBe(true);
  expect(await page.evaluate((s) => localStorage.getItem(`cma.session.${s}`), FIRM.slug)).toBeNull();
});

test("kilitte kalan süre geri sayılır, düğme kilitli kalır", async ({ page, mock }) => {
  mock.login = () => ({ ok: false, error: "locked", retry_after: 5 });
  await openFromQr(page);
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("0000");
  await page.getByRole("button", { name: "Devam et" }).click();
  // Ekran okuyucuya bir kez duyurulur; görünen sayaç azalır ama canlı bölgede değildir
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("Çok fazla deneme yapıldı. 0:05 sonra tekrar dene.");
  const visible = page.locator(".menu-error p[aria-hidden='true']");
  await expect(page.getByRole("button", { name: "Devam et" })).toBeDisabled();
  await expect(visible).toHaveText(/0:0[0-3] sonra/, { timeout: 4000 });
  await expect(alert).toHaveText("Çok fazla deneme yapıldı. 0:05 sonra tekrar dene.");
  await expect(page.getByRole("button", { name: "Devam et" })).toBeEnabled({ timeout: 6000 });
});

test("retry after a failed firm lookup moves focus to the new heading (#119)", async ({ page }) => {
  let failures = 1;
  await page.route("**/rest/v1/rpc/firm_login_info", (route) =>
    failures-- > 0 ? route.abort() : route.fallback(),
  );
  await openFromQr(page);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  // The retry button is replaced by the form: focus must not fall to <body>.
  await expect(page.getByRole("heading", { level: 1, name: "Bugün ne yemek istersin?" })).toBeFocused();
});

test("QR'sız açılış okutma yönlendirmesi gösterir", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "QR kodunu okut" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await openFromQr(page);
  await expect(page.getByLabel("Soyad")).toBeVisible();
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("45");
  await page.screenshot({ path: info.outputPath("giris.png"), fullPage: true });
});
