// Ekran okuyucu (VoiceOver, TalkBack, NVDA): duyurular, odak, erişilebilirlik ağacı, yakınlaştırma (#65).
import { hasHorizontalScroll } from "@cma/ui/e2e/axe";
import { expect, signInAs, test } from "./fixtures.ts";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("menüden bölüme geçince yeni sayfa duyurulur ve odak başlığa gider", async ({ page }, info) => {
  await signInAs(page, "admin");
  await page.goto("/haftalik-menu");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  if (info.project.name === "mobil") await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("link", { name: "Ayarlar" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Ayarlar" })).toBeFocused();
  await expect(page.locator("[data-route-announcer]")).toHaveText(/^Ayarlar · /);
});

test("İçeriğe atla: ilk Tab'da görünür, ana içeriğe götürür", async ({ page }) => {
  await signInAs(page, "admin");
  await page.goto("/haftalik-menu");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "İçeriğe atla" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#icerik")).toBeFocused();
});

test("kabuğun erişilebilirlik ağacı: yer işaretleri, menü, aktif sayfa", async ({ page }, info) => {
  test.skip(info.project.name === "mobil", "Masaüstü kenar menüsü");
  await signInAs(page, "yetkili");
  await page.goto("/calisanlarim");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("body")).toMatchAriaSnapshot(`
    - link "İçeriğe atla"
    - navigation "Ana menü":
      - list:
        - listitem:
          - link "Çalışanlarım"
        - listitem:
          - link "Günlük mutabakat"
        - listitem:
          - link "QR afişi"
      - text: Firma yetkilisi Aksoy Lojistik Burak Yetkili
      - group "Dil":
        - radio "Türkçe" [checked]
        - radio "English"
      - button "Çıkış yap"
    - main:
      - heading "Çalışanlarım" [level=1]
  `);
  await expect(page.getByRole("link", { name: "Çalışanlarım" })).toHaveAttribute("aria-current", "page");
});

test("giriş formunun erişilebilirlik ağacı", async ({ page }) => {
  await page.goto("/giris");
  await expect(page.getByRole("main")).toMatchAriaSnapshot(`
    - main:
      - group "Dil"
      - heading "Yönetim paneline giriş" [level=1]
      - textbox "E-posta"
      - textbox "Şifre"
      - button "Giriş yap" [disabled]
      - button "Şifremi unuttum"
  `);
});

test("%400 yakınlaştırmaya denk 320 px: yatay kaydırma yok", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/giris");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
  await signInAs(page, "admin");
  await page.goto("/haftalik-menu");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
});
