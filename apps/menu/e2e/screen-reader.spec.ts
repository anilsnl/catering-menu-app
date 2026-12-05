// Ekran okuyucu (VoiceOver, TalkBack) davranışı: duyurular, odak, erişilebilirlik ağacı ve %200+ yakınlaştırma (#65).
import { hasHorizontalScroll } from "@cma/ui/e2e/axe";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FIRM, QR, dishName, expect, signedIn, test } from "./fixtures.ts";

/** Catering markasının adı (logonun alternatif metni) tenant.json'dan; kodda tenant adı sabitlenmez. */
const BRAND = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
  ) as { name: string }
).name;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("girişten sonra yeni sayfa duyurulur ve odak sayfa başlığına gider", async ({ page }) => {
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  await page.getByRole("button", { name: "Devam et" }).click();
  const h1 = page.getByRole("heading", { level: 1, name: "Bugün" });
  await expect(h1).toBeFocused();
  await expect(page.locator("[data-route-announcer]")).toHaveText(/^Bugün · /);
});

test("giriş formunun erişilebilirlik ağacı", async ({ page }) => {
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(page.getByRole("main")).toMatchAriaSnapshot(`
    - main:
      - paragraph:
        - img "${BRAND}"
      - paragraph:
        - text: ${FIRM.name} için
        - img "Doğrulanmış firma"
      - heading "Bugün ne yemek istersin?" [level=1]
      - textbox "Soyad"
      - textbox "Telefonunun son 4 hanesi"
      - switch "Bu cihazda beni hatırla"
      - button "Devam et" [disabled]
      - link "KVKK Aydınlatma Metni"
  `);
  // Anahtarın açıklaması addan ayrı okunur
  await expect(
    page.getByRole("switch", { name: "Bu cihazda beni hatırla", exact: true }),
  ).toHaveAccessibleDescription("Ortak kullanılan bir cihazdaysan kapalı bırak.");
});

test.describe("oturum açık", () => {
  test.beforeEach(async ({ page }) => signedIn(page));

  test("seçim ekranının erişilebilirlik ağacı: başlık, günler, kategoriler, kartların durumu", async ({
    page,
  }) => {
    await page.goto("/aksoy/menu");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toMatchAriaSnapshot(`
      - main:
        - paragraph:
          - img "${BRAND}"
        - paragraph: ${FIRM.name} için
        - heading "Bugün" [level=1]
        - 'button "Hesap: Ayşe"'
        - group "Hafta günleri":
          - radio [checked]
        - region "Çorba":
          - heading "Çorba" [level=2]
          - text: Birini seç
          - list:
            - listitem:
              - button "Mercimek çorbası Vejetaryen" [pressed=false]
              - link "Mercimek çorbası detayı"
        - region "Ana yemek"
        - region "Yardımcı"
        - region "Tatlı / meyve"
        - status: 0 / 4 seçildi
        - button "Onayla" [disabled]
    `);
    // Günün kısa görünen etiketi ("Pzt 30") ekran okuyucuda tam adın yanında tekrar okunmaz
    const days = await page.getByRole("group", { name: "Hafta günleri" }).ariaSnapshot();
    expect(days).not.toMatch(/text: Pzt|strong:/);
  });

  test("seçim sayısı ve hata canlı bölgeden duyurulur", async ({ page, mock }) => {
    await page.goto("/aksoy/menu");
    await page.getByRole("button", { name: new RegExp(`^${dishName(2)}`) }).click();
    await expect(page.getByRole("status").filter({ hasText: "seçildi" })).toHaveText("1 / 4 seçildi");
    mock.selectError = "cutoff_passed";
    await page.getByRole("button", { name: new RegExp(`^${dishName(0)}`) }).click();
    await expect(page.getByRole("alert")).toHaveText(/Bu günün seçimi kapandı/);
  });

  test("detay diyaloğu: adlandırılmış, odak içeride, kapanınca açan bağlantıya döner", async ({ page }) => {
    await page.goto("/aksoy/menu");
    const info = page.getByRole("link", { name: `${dishName(2)} detayı` });
    await info.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: dishName(2) });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await expect(dialog).toMatchAriaSnapshot(`
      - dialog "${dishName(2)}":
        - heading "${dishName(2)}" [level=2]
        - button "Geri"
        - img "${dishName(2)} fotoğrafı"
        - paragraph: Ana yemek · 1/3
        - paragraph: ${dishName(2)} açıklaması
        - list "İçerik bilgisi":
          - listitem: Süt içerir
          - listitem: Gluten içerir
        - region "Bugünün diğer seçenekleri":
          - heading "Bugünün diğer seçenekleri" [level=3]
          - list:
            - listitem:
              - button "${dishName(3)}"
        - button "Bunu seç"
    `);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(info).toBeFocused();
  });

  for (const width of [320]) {
    test(`%400 yakınlaştırmaya denk ${width} px: yatay kaydırma yok`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await page.goto("/aksoy/menu");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await hasHorizontalScroll(page)).toBe(false);
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      expect(await hasHorizontalScroll(page)).toBe(false);
    });
  }
});
