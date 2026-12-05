import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { F, emp, mockEmployees, xlsx, type Db } from "./employeesMock.ts";
import { expect, signInAs, test } from "./fixtures.ts";

// Çalışanlarım (#25), firma yetkilisi; iki firmalı yetkili (#70); Excel (#17).
// RLS yetkiliye yalnızca kendi firmalarını verir: taklitte `firms` yalnızca onun firmalarını döner.

function seed(firms: Db["firms"]): Db {
  return {
    firms,
    employees: [
      emp(F.aksoy, "Ayşe", "Yılmaz", "4521"),
      emp(F.aksoy, "Mehmet", "Kaya", "0873"),
      emp(F.aksoy, "Elif", "Demir", "3390"),
      emp(F.aksoy, "Burak", "Şahin", "6612", { is_active: false }),
      emp(F.nova, "Can", "Yıldız", "7745"),
    ],
    last: {},
  };
}
const AKSOY = { id: F.aksoy, name: "Aksoy Lojistik", quota: 10 };
const NOVA = { id: F.nova, name: "Nova Yazılım", quota: 5 };

const list = (page: Page) => page.getByRole("region", { name: "Çalışan listesi" });
const names = (page: Page) => list(page).locator(".emp-row__name");
const meter = (page: Page) => page.getByRole("meter", { name: "Kontenjan" });
const addForm = (page: Page) => page.getByRole("complementary", { name: "Çalışan ekle" });

/** Masaüstünde kenar menü, mobilde menü düğmesiyle açılan alt sayfa. */
async function openNav(page: Page) {
  const isMobile = (page.viewportSize()?.width ?? 1280) <= 720;
  if (isMobile) await page.getByRole("button", { name: "Menü" }).click();
  return isMobile
    ? page.getByRole("dialog").getByRole("navigation", { name: "Ana menü" })
    : page.getByRole("navigation", { name: "Ana menü" }).first();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "yetkili");
});

test("yetkili kendi firmasının çalışanlarını yönetir: kontenjan halkası, iletişim mesajı; anonimleştirme yok", async ({
  page,
}) => {
  const db = seed([AKSOY]);
  const m = await mockEmployees(page, db);
  await page.goto("/calisanlarim");
  await expect(page.getByRole("heading", { level: 1, name: "Çalışanlarım" })).toBeVisible();
  await expect(page.locator(".admin-page-header__eyebrow")).toHaveText("Aksoy Lojistik");
  // Firma seçici yok (tek firma); veri seçili firmadan
  await expect(page.locator("#icerik").getByRole("combobox", { name: "Firma" })).toHaveCount(0);
  await expect(names(page)).toHaveText(["Elif Demir", "Mehmet Kaya", "Ayşe Yılmaz"]);
  await expect(meter(page)).toHaveAttribute("aria-valuetext", "10 kişilik kontenjanın 3 kişisi dolu");
  await expect(addForm(page)).toContainText(/7 kişilik boş yer · Artırmak için .+ ile görüşün\./);
  expect(m.calls.gets.every((q) => q.includes(`firm_id=eq.${F.aksoy}`))).toBe(true);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Düzenle: durum değiştirilebilir, kişisel veri silme (yalnızca catering) yok
  await list(page).getByRole("button", { name: "Düzenle: Mehmet Kaya" }).click();
  const dialog = page.getByRole("dialog", { name: "Çalışanı düzenle" });
  await expect(dialog.getByRole("button", { name: "Pasife al" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Kişisel verilerini sil" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Pasife al" }).click();
  await page
    .getByRole("dialog", { name: "Pasife alınsın mı?" })
    .getByRole("button", { name: "Pasife al" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Mehmet Kaya pasife alındı." })).toBeVisible();
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "2");
  // Silme yok: yalnızca pasife alma isteği
  expect(m.calls.patches).toEqual([{ id: db.employees[1]!.id, body: { is_active: false } }]);
  expect(m.bodies.some((b) => b.startsWith("DELETE"))).toBe(false);
});

test("kontenjan doluyken ekleme pasif ve 'catering ile görüşün'; Excel'de kontenjanı aşan satırlar ayrı listelenir, yazılmaz", async ({
  page,
}) => {
  const db = seed([{ ...AKSOY, quota: 4 }]);
  const m = await mockEmployees(page, db);
  await page.goto("/calisanlarim");
  await expect(meter(page)).toHaveAttribute("aria-valuetext", "4 kişilik kontenjanın 3 kişisi dolu");

  await page.getByLabel("Dosya seç").setInputFiles(
    await xlsx([
      ["Zeynep", "Çelik", "0532 000 12 04"],
      ["Oğuz", "Tan", "0505 777 88 99"],
      ["Burak", "Şahin", "0533 000 66 12"],
    ]),
  );
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("list", { name: "Özet" })).toContainText("Eklenecek: 1");
  const over = dialog.getByRole("region", { name: "Kontenjanı aşan satırlar (eklenmeyecek): 2" });
  await expect(over.getByRole("listitem")).toHaveText([
    "Satır 3 Oğuz Tan · •••• 88 99",
    "Satır 4 Burak Şahin · •••• 66 12",
  ]);
  await dialog.getByRole("button", { name: "1 kişiyi ekle" }).click();
  await expect(dialog.getByRole("status")).toHaveText("1 çalışan eklendi, 0 çalışan yeniden aktif edildi.");
  await dialog.getByRole("button", { name: "Kapat" }).last().click();

  // Yazılan yalnızca kontenjan dahilindeki satır; artık dolu
  expect(db.employees.filter((e) => e.firm_id === F.aksoy && e.is_active).map((e) => e.first_name)).toEqual([
    "Ayşe",
    "Mehmet",
    "Elif",
    "Zeynep",
  ]);
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "4");
  const add = addForm(page).getByRole("button", { name: "Ekle" });
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAccessibleDescription(
    /Kontenjan dolu, yeni çalışan eklenemez\. Önce birini pasife alın ya da .+ ile görüşün\./,
  );
  await expect(addForm(page)).toContainText(/Kontenjan dolu\. Artırmak için .+ ile görüşün\./);
  expect(m.calls.rpc.map((c) => [c.fn, c.body.p_firm_id, c.body.p_dry_run])).toEqual([
    ["import_employees", F.aksoy, true],
    ["import_employees", F.aksoy, false],
  ]);
  expect(axeSummary(await axe(page))).toEqual([]);
});

// #70'in kalan kabul kriteri: iki firmanın çalışanlarını görür; geçişte liste ve kontenjan değişir, adres korunur
test("iki firmalı yetkili: firma seçiciyle geçiş liste ve kontenjanı değiştirir; seçim adreste, eklemeler seçili firmaya", async ({
  page,
}, info) => {
  const db = seed([AKSOY, NOVA]);
  const m = await mockEmployees(page, db);
  await page.goto("/calisanlarim");
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${F.aksoy}$`));
  await expect(names(page)).toHaveText(["Elif Demir", "Mehmet Kaya", "Ayşe Yılmaz"]);
  await expect(meter(page)).toHaveAttribute("aria-valuetext", "10 kişilik kontenjanın 3 kişisi dolu");
  await expect(page.locator(".admin-page-header__eyebrow")).toHaveText("Aksoy Lojistik");

  let nav = await openNav(page);
  await nav.getByRole("combobox", { name: "Firma" }).selectOption({ label: "Nova Yazılım" });
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${F.nova}$`));
  if ((page.viewportSize()?.width ?? 1280) <= 720) await page.keyboard.press("Escape");
  await expect(page.locator(".admin-page-header__eyebrow")).toHaveText("Nova Yazılım");
  await expect(names(page)).toHaveText(["Can Yıldız"]);
  await expect(meter(page)).toHaveAttribute("aria-valuetext", "5 kişilik kontenjanın 1 kişisi dolu");
  expect(m.calls.gets.some((q) => q.includes(`firm_id=eq.${F.nova}`))).toBe(true);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Ekleme seçili firmaya gider
  const form = addForm(page);
  await form.getByLabel("Ad", { exact: true }).fill("Deniz");
  await form.getByLabel("Soyad").fill("Ak");
  await form.getByLabel("Telefonun son 4 hanesi").fill("2222");
  await form.getByRole("button", { name: "Ekle" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Deniz Ak eklendi." })).toBeVisible();
  expect(m.calls.posts).toEqual([
    { firm_id: F.nova, first_name: "Deniz", last_name: "Ak", phone_last4: "2222" },
  ]);
  await expect(names(page)).toHaveText(["Deniz Ak", "Can Yıldız"]);
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "2");
  await page.screenshot({
    path: info.outputPath("iki-firma-nova.png"),
    fullPage: true,
    animations: "disabled",
  });

  // Yenilemede ve bölümler arası gidip gelince seçim korunur
  await page.reload();
  await expect(names(page)).toHaveText(["Deniz Ak", "Can Yıldız"]);
  nav = await openNav(page);
  await nav.getByRole("link", { name: "Günlük mutabakat" }).click();
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?firma=${F.nova}$`));
  nav = await openNav(page);
  await nav.getByRole("link", { name: "Çalışanlarım" }).click();
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${F.nova}$`));
  await expect(names(page)).toHaveText(["Deniz Ak", "Can Yıldız"]);

  // Geri Aksoy'a
  nav = await openNav(page);
  await nav.getByRole("combobox", { name: "Firma" }).selectOption({ label: "Aksoy Lojistik" });
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${F.aksoy}$`));
  if ((page.viewportSize()?.width ?? 1280) <= 720) await page.keyboard.press("Escape");
  await expect(names(page)).toHaveText(["Elif Demir", "Mehmet Kaya", "Ayşe Yılmaz"]);
  await expect(meter(page)).toHaveAttribute("aria-valuetext", "10 kişilik kontenjanın 3 kişisi dolu");
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  const db = seed([{ ...AKSOY, quota: 4 }]);
  db.employees.push(emp(F.aksoy, "Selin", "Kaya", "0873"));
  await mockEmployees(page, db);
  await page.goto("/calisanlarim");
  await expect(names(page).first()).toBeVisible();
  await page.screenshot({
    path: info.outputPath("calisanlarim.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("firm admin screen has no all-firms mode and never calls the cross-firm search", async ({ page }) => {
  const m = await mockEmployees(page, seed([AKSOY, NOVA]));
  await page.goto("/calisanlarim?firma=tumu&ara=can");
  // An unknown firm falls back to the first own firm, as before
  await expect(page).toHaveURL(new RegExp(`/calisanlarim\\?firma=${F.aksoy}`));
  await expect(names(page)).toHaveText(["Elif Demir", "Mehmet Kaya", "Ayşe Yılmaz"]);
  await expect(page.getByRole("option", { name: "Tüm firmalar" })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Tüm firmalarda ad veya soyad ara" })).toHaveCount(0);
  expect(m.calls.rpc.filter((c) => c.fn === "search_employees")).toEqual([]);
});
