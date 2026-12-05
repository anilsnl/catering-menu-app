import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import { PASSWORD, STORAGE_KEY, SUPABASE, expect, signInAs, test } from "./fixtures.ts";

const CATERING_NAV = [
  "Haftalık Menü",
  "Yemekler",
  "Paketler",
  "Firmalar & QR",
  "Çalışanlar",
  "Günlük Seçimler",
  "Landing",
  "Ayarlar",
  "Yöneticiler",
];

test.beforeEach(async ({ page }) => {
  // Testler Türkçe metinlerle yazıldı; tarayıcı dili ne olursa olsun tr
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

/** Masaüstünde kenar menü, mobilde menü düğmesiyle açılan alt sayfa. */
async function openNav(page: import("@playwright/test").Page) {
  const isMobile = (page.viewportSize()?.width ?? 1280) <= 720;
  if (isMobile) await page.getByRole("button", { name: "Menü" }).click();
  return isMobile
    ? page.getByRole("dialog").getByRole("navigation", { name: "Ana menü" })
    : page.getByRole("navigation", { name: "Ana menü" }).first();
}

test("oturumsuz kullanıcı giriş ekranına yönlenir; giriş ekranı erişilebilir", async ({ page, mock }) => {
  await page.goto("/yemekler");
  await expect(page).toHaveURL(/\/giris$/);
  await expect(page.getByRole("heading", { name: "Yönetim paneline giriş" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  expect(mock.rest).toEqual([]);
});

test("yanlış şifre hata verir; doğru şifreyle rol ana sayfasına girilir", async ({ page }) => {
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill("admin@test.local");
  await page.getByLabel("Şifre").fill("yanlis");
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page.getByText("E-posta ya da şifre hatalı.")).toBeVisible();
  await expect(page.getByLabel("Şifre")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/haftalik-menu$/);
  await expect(page.getByRole("heading", { level: 1, name: "Haftalık Menü" })).toBeVisible();
});

test("catering admin dokuz bölümü görür", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/");
  await expect(page).toHaveURL(/\/haftalik-menu$/);
  const nav = await openNav(page);
  await expect(nav.getByRole("link")).toHaveText(CATERING_NAV);
  await expect(nav.getByRole("link", { name: "Haftalık Menü" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByText("Catering yöneticisi")).toBeVisible();
});

test("firma yetkilisi yalnızca kendi üç bölümünü, firma adını ve rol rozetini görür", async ({ page }) => {
  await signInAs(page, "yetkili");
  await page.goto("/");
  await expect(page).toHaveURL(/\/calisanlarim$/);
  const nav = await openNav(page);
  await expect(nav.getByRole("link")).toHaveText(["Çalışanlarım", "Günlük mutabakat", "QR afişi"]);
  await expect(nav.getByText("Aksoy Lojistik")).toBeVisible();
  await expect(nav.getByText("Firma yetkilisi")).toBeVisible();
  // Tek firması olana firma seçici gösterilmez, adres firma taşımaz
  await expect(nav.getByRole("combobox", { name: "Firma" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Günlük mutabakat" })).toHaveAttribute("href", "/mutabakat");
  await expect(page.locator("#icerik")).toContainText("Aksoy Lojistik");
});

// Birden fazla firması olan firma yetkilisi (#70). RLS kişinin firmalarını döner; burada taklit edilir.
const AKSOY = "00000000-0000-0000-0000-00000000f001";
const NOVA = "00000000-0000-0000-0000-00000000f002";
async function twoFirms(page: import("@playwright/test").Page) {
  await page.route(`${SUPABASE}/rest/v1/firms*`, (route) =>
    route.fulfill({
      json: [
        { id: AKSOY, name: "Aksoy Lojistik" },
        { id: NOVA, name: "Nova Yazılım" },
      ],
    }),
  );
}

test("iki firmalı yetkili firma değiştirir; seçim adreste ve bölümler arası korunur", async ({
  page,
}, info) => {
  await twoFirms(page);
  await signInAs(page, "yetkili");
  await page.goto("/");
  // Adres her zaman gösterilen firmayı söyler: ilk firma
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${AKSOY}$`));
  await expect(page.locator("#icerik")).toContainText("Aksoy Lojistik");

  let nav = await openNav(page);
  const firm = nav.getByRole("combobox", { name: "Firma" });
  await expect(firm).toHaveValue(AKSOY);
  await expect(firm.getByRole("option")).toHaveText(["Aksoy Lojistik", "Nova Yazılım"]);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await firm.focus();
  await firm.selectOption({ label: "Nova Yazılım" });
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${NOVA}$`));
  await expect(page.locator("#icerik")).toContainText("Nova Yazılım");
  await expect(firm).toBeFocused();

  // Başka bölüme geçince seçim korunur
  await nav.getByRole("link", { name: "Günlük mutabakat" }).click();
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?firma=${NOVA}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Günlük mutabakat" })).toBeVisible();
  await expect(page.locator("#icerik")).toContainText("Nova Yazılım");
  nav = await openNav(page);
  await expect(nav.getByRole("combobox", { name: "Firma" })).toHaveValue(NOVA);
  await expect(nav.getByRole("link", { name: "Çalışanlarım" })).toHaveAttribute(
    "href",
    `/calisanlarim?firma=${NOVA}`,
  );
  await page.screenshot({ path: info.outputPath("iki-firma.png"), animations: "disabled" });

  // Yenilemede de aynı firma
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Günlük mutabakat" })).toBeVisible();
  await expect(page.locator("#icerik")).toContainText("Nova Yazılım");
});

test("yetkisiz ya da geçersiz firma id'si ilk firmaya düşer", async ({ page }) => {
  await twoFirms(page);
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?firma=00000000-0000-0000-0000-0000000000ff");
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?firma=${AKSOY}$`));
  await expect(page.locator("#icerik")).toContainText("Aksoy Lojistik");
  const nav = await openNav(page);
  await expect(nav.getByRole("combobox", { name: "Firma" })).toHaveValue(AKSOY);
});

test("firma yetkilisi /yemekler adresinde 403 görür ve veri isteği gitmez", async ({ page, mock }) => {
  await signInAs(page, "yetkili");
  await page.goto("/yemekler");
  await expect(page.getByRole("heading", { name: "Bu sayfaya erişimin yok" })).toBeVisible();
  // Yalnızca kendi profili ve firması okunur; yemek verisi istenmez
  expect([...new Set(mock.rest)].sort()).toEqual(["firms", "profiles"]);
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("bilinmeyen adres 404", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/olmayan-sayfa");
  await expect(page.getByRole("heading", { name: "Sayfa bulunamadı" })).toBeVisible();
});

test("profili olmayan hesap panele giremez", async ({ page }) => {
  await signInAs(page, "profilsiz");
  await page.goto("/haftalik-menu");
  await expect(page).toHaveURL(/\/giris$/);
  await expect(page.getByRole("alert")).toHaveText(/erişimi yok/);
});

test("kabuk erişilebilir ve yatay kaydırma yok; menüden gezinme çalışır", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/haftalik-menu");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
  expect(axeSummary(await axe(page))).toEqual([]);

  const nav = await openNav(page);
  expect(axeSummary(await axe(page))).toEqual([]);
  await nav.getByRole("link", { name: "Ayarlar" }).click();
  await expect(page).toHaveURL(/\/ayarlar$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ayarlar" })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("çıkış oturumu siler ve giriş ekranına döner", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/haftalik-menu");
  const nav = await openNav(page);
  await nav.getByRole("button", { name: "Çıkış yap" }).click();
  await expect(page).toHaveURL(/\/giris$/);
  expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();
});

test("şifremi unuttum: hesap var mı söylemeden aynı mesajı gösterir", async ({ page }) => {
  await page.goto("/giris");
  await page.getByRole("button", { name: "Şifremi unuttum" }).click();
  await page.getByLabel("E-posta").fill("biri@test.local");
  await page.getByRole("button", { name: "Bağlantıyı gönder" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Bu adres kayıtlıysa" })).toBeVisible();
});

test("login: each view change moves focus to the new heading; the sent message is announced (#119)", async ({
  page,
}) => {
  await page.goto("/giris");
  await page.getByRole("button", { name: "Şifremi unuttum" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Şifreni sıfırla" })).toBeFocused();

  // The status region must already be in the page before its text arrives, or screen readers may skip it.
  await page.evaluate(() =>
    document.querySelectorAll("[role=status]").forEach((el) => el.setAttribute("data-before-submit", "")),
  );
  await page.getByLabel("E-posta").fill("biri@test.local");
  await page.getByRole("button", { name: "Bağlantıyı gönder" }).click();
  await expect(
    page.locator("main [role=status][data-before-submit]").filter({ hasText: "Bu adres kayıtlıysa" }),
  ).toHaveText("Bu adres kayıtlıysa sıfırlama bağlantısı gönderildi. E-postanı kontrol et.");
  await expect(page.getByRole("heading", { level: 1, name: "Şifreni sıfırla" })).toBeFocused();

  await page.getByRole("button", { name: "Girişe dön" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Yönetim paneline giriş" })).toBeFocused();
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("şifre belirleme bağlantısı oturumsuz açılırsa geçersiz bağlantı mesajı", async ({ page }) => {
  await page.goto("/auth/set-password");
  await expect(page.getByRole("alert")).toHaveText(/süresi dolmuş ya da geçersiz/);
});

test("şifre belirleme: kısa ve uyuşmayan şifre reddedilir", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/auth/set-password");
  await page.getByLabel("Yeni şifre", { exact: true }).fill("kisa");
  await page.getByLabel("Yeni şifre (tekrar)").fill("kisa");
  await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
  await expect(page.getByText("Şifre en az 10 karakter olmalı.")).toBeVisible();
  await page.getByLabel("Yeni şifre", { exact: true }).fill("uzun-bir-sifre-1");
  await page.getByLabel("Yeni şifre (tekrar)").fill("uzun-bir-sifre-2");
  await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
  await expect(page.getByText("Şifreler aynı değil.")).toBeVisible();
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await page.goto("/giris");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.screenshot({ path: info.outputPath("giris.png") });
  await signInAs(page, "yetkili");
  await page.goto("/calisanlarim");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.screenshot({ path: info.outputPath("firma-yetkilisi.png") });
  await openNav(page);
  await page.screenshot({ path: info.outputPath("menu.png") });
  await page.goto("/yemekler");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.screenshot({ path: info.outputPath("403.png") });
});
