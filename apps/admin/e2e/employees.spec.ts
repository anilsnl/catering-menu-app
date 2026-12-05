import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { F, emp, mockEmployees, pgError, readDownload, xlsx, type Db } from "./employeesMock.ts";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";

// Çalışanlar (#16), catering yöneticisi; Excel (#17). Supabase taklidi: e2e/employeesMock.ts.

function seed(): Db {
  const today = new Date();
  today.setUTCMinutes(today.getUTCMinutes() - 5);
  const ayse = emp(F.aksoy, "Ayşe", "Yılmaz", "4521");
  const mehmet = emp(F.aksoy, "Mehmet", "Kaya", "0873");
  const selin = emp(F.aksoy, "Selin", "Kaya", "0873");
  const burak = emp(F.aksoy, "Burak", "Şahin", "6612");
  const zeynep = emp(F.aksoy, "Zeynep", "Çelik", "1204");
  const elif = emp(F.aksoy, "Elif", "Demir", "3390", { is_active: false });
  const can = emp(F.nova, "Can", "Yıldız", "7745");
  return {
    firms: [
      { id: F.aksoy, name: "Aksoy Lojistik", quota: 10 },
      { id: F.nova, name: "Nova Yazılım", quota: 5 },
    ],
    employees: [ayse, mehmet, selin, burak, zeynep, elif, can],
    last: { [ayse.id]: today.toISOString(), [burak.id]: "2026-11-02T08:00:00Z" },
  };
}

const list = (page: Page) => page.getByRole("region", { name: "Çalışan listesi" });
const rowOf = (page: Page, name: string) => list(page).getByRole("listitem").filter({ hasText: name });
const addForm = (page: Page) => page.getByRole("complementary", { name: "Çalışan ekle" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

/**
 * İndirmeye verilen dosya adı (`<a download>`). Tarayıcının önerdiği ad makinenin yerel ayarına bağlı
 * (UTF-8 olmayan Linux'ta Türkçe karakterli ad "download" olur); uygulamanın verdiği ad buradan okunur.
 */
async function recordDownloadNames(page: Page) {
  await page.addInitScript(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      const w = window as unknown as { __downloads?: string[] };
      if (this.download) w.__downloads = [...(w.__downloads ?? []), this.download];
      click.call(this);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __downloads?: string[] }).__downloads ?? []);
}

test("liste: firma seçici, Türkçe karakter duyarsız arama, durum süzgeci, kontenjan, son seçim", async ({
  page,
}) => {
  const db = seed();
  const m = await mockEmployees(page, db);
  await page.goto("/calisanlar");
  await expect(page.getByRole("heading", { level: 1, name: "Çalışanlar" })).toBeVisible();
  await expect(page.locator(".admin-page-header__eyebrow")).toHaveText("2 firma · 6 aktif çalışan");
  await expect(page.getByRole("combobox", { name: "Firma" })).toHaveValue(F.aksoy);

  // Aktifler soyada göre (Türk alfabesi): Çelik, Kaya, Kaya, Şahin, Yılmaz
  await expect(list(page).getByRole("listitem")).toHaveCount(5);
  await expect(list(page).locator(".emp-row__name")).toHaveText([
    "Zeynep Çelik",
    "Mehmet Kaya",
    "Selin Kaya",
    "Burak Şahin",
    "Ayşe Yılmaz",
  ]);
  await expect(rowOf(page, "Ayşe Yılmaz")).toContainText("•••• 45 21");
  await expect(rowOf(page, "Ayşe Yılmaz")).toContainText("YILMAZ · 4521");
  await expect(rowOf(page, "Ayşe Yılmaz")).toContainText(/Bugün \d\d:\d\d seçti/);
  await expect(rowOf(page, "Burak Şahin")).toContainText("2 Kas seçti");
  await expect(rowOf(page, "Zeynep Çelik")).toContainText("Henüz seçmedi");
  await expect(rowOf(page, "Mehmet Kaya")).toContainText("Giriş yapamıyor");

  // Kontenjan halkası
  const meter = page.getByRole("meter", { name: "Kontenjan" });
  await expect(meter).toHaveAttribute("aria-valuetext", "10 kişilik kontenjanın 5 kişisi dolu");
  await expect(addForm(page)).toContainText("5 kişilik boş yer");

  // Arama: büyük/küçük harf ve Türkçe karakter duyarsız; ad, soyad ya da son 4 hane
  const search = page.getByRole("searchbox", { name: "Çalışan ara" });
  await search.fill("SAHİN");
  await expect(list(page).locator(".emp-row__name")).toHaveText(["Burak Şahin"]);
  await expect(page.getByRole("status").filter({ hasText: "1 kişi" })).toBeVisible();
  await search.fill("0873");
  await expect(list(page).locator(".emp-row__name")).toHaveText(["Mehmet Kaya", "Selin Kaya"]);
  await search.fill("celik zey");
  await expect(list(page).locator(".emp-row__name")).toHaveText(["Zeynep Çelik"]);
  await search.fill("");

  // Pasifler
  await page.getByRole("radio", { name: "Pasif (1)" }).check();
  await expect(list(page).locator(".emp-row__name")).toHaveText(["Elif Demir"]);
  await expect(rowOf(page, "Elif Demir")).toContainText("Pasif");
  await expect(rowOf(page, "Elif Demir").getByRole("button", { name: "Aktif et: Elif Demir" })).toBeVisible();
  await page.getByRole("radio", { name: "Tümü (6)" }).check();
  await expect(list(page).getByRole("listitem")).toHaveCount(6);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Firma değişince liste ve kontenjan o firmanın; seçim adreste
  await page.getByRole("combobox", { name: "Firma" }).selectOption({ label: "Nova Yazılım" });
  await expect(page).toHaveURL(new RegExp(`/calisanlar\\?firma=${F.nova}$`));
  await expect(list(page).locator(".emp-row__name")).toHaveText(["Can Yıldız"]);
  await expect(meter).toHaveAttribute("aria-valuetext", "5 kişilik kontenjanın 1 kişisi dolu");
  expect(m.calls.gets.some((q) => q.includes(`firm_id=eq.${F.nova}`))).toBe(true);
});

test("çakışma bandı ve kırmızı anahtar; 'Düzelt' düzenleme penceresini açar, kaydedince bant kalkar", async ({
  page,
}) => {
  const db = seed();
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const band = page.getByRole("region", { name: "Giriş çakışması" });
  await expect(band).toContainText(
    "Mehmet Kaya ve Selin Kaya aynı giriş bilgisini kullanıyor (KAYA · 0873). Biri düzeltilene kadar hiçbiri giriş yapamaz.",
  );
  await expect(rowOf(page, "Selin Kaya").locator(".cma-pill--danger")).toHaveText(
    "Giriş anahtarı: KAYA · 0873 · çakışıyor",
  );
  await expect(rowOf(page, "Ayşe Yılmaz").locator(".cma-pill--danger")).toHaveCount(0);

  await band.getByRole("button", { name: "Düzelt: Selin Kaya" }).click();
  const dialog = page.getByRole("dialog", { name: "Çalışanı düzenle" });
  await expect(dialog.getByLabel("Ad", { exact: true })).toHaveValue("Selin");
  await expect(dialog.getByLabel("Telefonun son 4 hanesi")).toHaveValue("0873");
  await expect(dialog).toContainText("Bu giriş anahtarı Mehmet Kaya ile aynı.");
  expect(axeSummary(await axe(page))).toEqual([]);
  await dialog.getByLabel("Telefonun son 4 hanesi").fill("0874");
  await expect(dialog).not.toContainText("Bu giriş anahtarı");
  await expect(dialog.locator(".emp-key-preview")).toContainText("KAYA · 0874");
  await dialog.getByRole("button", { name: "Kaydet" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Selin Kaya güncellendi." })).toBeVisible();
  await expect(band).toBeHidden();
  await expect(rowOf(page, "Mehmet Kaya")).not.toContainText("Giriş yapamıyor");
  expect(m.calls.patches).toEqual([
    { id: db.employees[2]!.id, body: { first_name: "Selin", last_name: "Kaya", phone_last4: "0874" } },
  ]);
});

test("ekle: yalnızca son 4 hane istenir, giriş anahtarı önizlenir, çakışma uyarılır; istek gövdesi", async ({
  page,
}) => {
  const db = seed();
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const form = addForm(page);
  // Tam telefon alanı yok
  await expect(form.getByRole("textbox")).toHaveCount(3);
  await expect(form.locator('input[type="tel"]')).toHaveCount(0);

  await form.getByRole("button", { name: "Ekle" }).click();
  await expect(form.getByLabel("Ad", { exact: true })).toBeFocused();
  await expect(form.getByText("Adı yazın (en çok 80 karakter).", { exact: true })).toBeVisible();
  expect(m.calls.posts).toEqual([]);

  await form.getByLabel("Ad", { exact: true }).fill("  Deniz ");
  await form.getByLabel("Soyad").fill("kaya");
  // Yalnızca rakam, en çok 4 hane
  await form.getByLabel("Telefonun son 4 hanesi").pressSequentially("05x0873");
  await expect(form.getByLabel("Telefonun son 4 hanesi")).toHaveValue("0508");
  await form.getByLabel("Telefonun son 4 hanesi").fill("0873");
  await expect(form.locator(".emp-key-preview")).toContainText("KAYA · 0873");
  await expect(form).toContainText("Bu giriş anahtarı Mehmet Kaya ve Selin Kaya ile aynı.");
  await form.getByLabel("Telefonun son 4 hanesi").fill("1111");
  await expect(form).not.toContainText("Bu giriş anahtarı");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await form.getByRole("button", { name: "Ekle" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Deniz kaya eklendi." })).toBeVisible();
  expect(m.calls.posts).toEqual([
    { firm_id: F.aksoy, first_name: "Deniz", last_name: "kaya", phone_last4: "1111" },
  ]);
  await expect(rowOf(page, "Deniz kaya")).toContainText("KAYA · 1111");
  // Form boşaldı, odak ilk alanda (art arda ekleme)
  await expect(form.getByLabel("Ad", { exact: true })).toBeFocused();
  await expect(form.getByLabel("Ad", { exact: true })).toHaveValue("");
  await expect(page.getByRole("meter", { name: "Kontenjan" })).toHaveAttribute("aria-valuenow", "6");
});

test("kontenjan doluyken 'Ekle' pasif ve nedeni yazılı; istek gitmez", async ({ page }) => {
  const db = seed();
  db.firms[0]!.quota = 5;
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const form = addForm(page);
  await expect(form).toContainText("Kontenjan dolu.");
  const add = form.getByRole("button", { name: "Ekle" });
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAccessibleDescription(/Kontenjan dolu, yeni çalışan eklenemez/);
  await form.getByLabel("Ad", { exact: true }).fill("Deniz");
  await form.getByLabel("Soyad").fill("Ak");
  await form.getByLabel("Telefonun son 4 hanesi").fill("2222");
  // Düğme odaklanabilir kalır (aria-disabled); Enter ile gönderim de istek göndermez
  await form.getByLabel("Telefonun son 4 hanesi").press("Enter");
  await add.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  expect(m.calls.posts).toEqual([]);
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("sunucu kontenjan hatası (hint quota_exceeded) anlaşılır mesajla gösterilir", async ({ page }) => {
  const db = seed();
  // Arayüz yer var sanıyor (ör. başka sekmede eklendi); trigger reddeder
  await mockEmployees(page, db, { insert: [pgError("quota_exceeded")] });
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const form = addForm(page);
  await form.getByLabel("Ad", { exact: true }).fill("Deniz");
  await form.getByLabel("Soyad").fill("Ak");
  await form.getByLabel("Telefonun son 4 hanesi").fill("2222");
  await form.getByRole("button", { name: "Ekle" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Kontenjan dolu: bu firmada daha fazla aktif çalışan olamaz. Yer açmak için önce birini pasife alın.",
  );
  await expect(form.getByLabel("Ad", { exact: true })).toHaveValue("Deniz");
});

test("pasife alma onaylı; pasif çalışan yeniden aktif edilir, kontenjan doluysa anlaşılır hata", async ({
  page,
}) => {
  const db = seed();
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await rowOf(page, "Burak Şahin").getByRole("button", { name: "Pasife al: Burak Şahin" }).click();
  const confirm = page.getByRole("dialog", { name: "Pasife alınsın mı?" });
  await expect(confirm).toContainText("Burak Şahin menüye giriş yapamaz. Geçmiş seçimleri raporlarda kalır");
  await expect(confirm.getByRole("button", { name: "Vazgeç" })).toBeFocused();
  await confirm.getByRole("button", { name: "Pasife al" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Burak Şahin pasife alındı." })).toBeVisible();
  await expect(rowOf(page, "Burak Şahin")).toHaveCount(0);
  // Satır kalktı: odak listenin başlığında
  await expect(page.getByRole("heading", { name: "Çalışan listesi" })).toBeFocused();
  expect(m.calls.patches).toEqual([{ id: db.employees[3]!.id, body: { is_active: false } }]);

  await page.getByRole("radio", { name: /^Pasif/ }).check();
  await rowOf(page, "Elif Demir").getByRole("button", { name: "Aktif et: Elif Demir" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Elif Demir yeniden aktif." })).toBeVisible();
  expect(m.calls.patches.at(-1)).toEqual({ id: db.employees[5]!.id, body: { is_active: true } });

  // Kontenjan doldu: yeniden aktif etme sunucuda reddedilir
  db.firms[0]!.quota = 5;
  await rowOf(page, "Burak Şahin").getByRole("button", { name: "Aktif et: Burak Şahin" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Kontenjan dolu" })).toBeVisible();
  await expect(rowOf(page, "Burak Şahin")).toBeVisible();
});

test("KVKK: kişisel veriler onayla silinir (anonymize_employee); satır anonim görünür", async ({ page }) => {
  const db = seed();
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await rowOf(page, "Zeynep Çelik").getByRole("button", { name: "Düzenle: Zeynep Çelik" }).click();
  const dialog = page.getByRole("dialog", { name: "Çalışanı düzenle" });
  await dialog.getByRole("button", { name: "Kişisel verilerini sil" }).click();
  const confirm = page.getByRole("dialog", { name: "Kişisel veriler silinsin mi?" });
  await expect(confirm).toContainText("Bu işlem geri alınamaz.");
  await confirm.getByRole("button", { name: "Kalıcı olarak sil" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: "Çalışanın kişisel verileri silindi." }),
  ).toBeVisible();
  expect(m.calls.rpc).toEqual([{ fn: "anonymize_employee", body: { p_employee_id: db.employees[4]!.id } }]);
  await page.getByRole("radio", { name: /^Pasif/ }).check();
  const anon = rowOf(page, "Anonim çalışan");
  await expect(anon).toContainText("Kişisel verisi silindi");
  await expect(anon.getByRole("button")).toHaveCount(0);
});

test("Excel şablonu tenant'ın varsayılan dilinde başlık taşır (arayüz İngilizce olsa da)", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "en"));
  const names = await recordDownloadNames(page);
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download template" }).click();
  const file = await download;
  expect(await names()).toEqual(["Çalışan şablonu.xlsx"]);
  expect(await readDownload(file)).toEqual([["Ad", "Soyad", "Telefon"]]);
});

test("Excel'e aktar: görünen liste; son 4 hane metin, dosya yeniden içe aktarılabilir", async ({ page }) => {
  const names = await recordDownloadNames(page);
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await page.getByRole("searchbox", { name: "Çalışan ara" }).fill("kaya");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Excel'e aktar" }).click();
  const file = await download;
  expect(await names()).toEqual([expect.stringMatching(/^Aksoy Lojistik çalışanlar \d{4}-\d\d-\d\d\.xlsx$/)]);
  expect(await readDownload(file)).toEqual([
    ["Ad", "Soyad", "Son 4 hane", "Durum"],
    ["Mehmet", "Kaya", "0873", "Aktif"],
    ["Selin", "Kaya", "0873", "Aktif"],
  ]);
});

test("Excel içe aktarma: önizleme raporu, kontenjanı aşanlar ayrı, çakışma uyarısı, onayla tek çağrıda yazma; tam telefon ağa çıkmaz", async ({
  page,
}, info) => {
  const db = seed();
  db.firms[0]!.quota = 8; // 5 aktif → 3 yer
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const file = await xlsx([
    ["Deniz", "Ak", "0532 111 22 33"], // ekle
    ["Elif", "Demir", "+90 (544) 555 33 90"], // pasif → yeniden aktif
    ["Ayşe", "Yılmaz", "05301234521"], // zaten kayıtlı
    ["Kerem", "Kaya", 5551230873], // ekle, giriş çakışması
    ["Hülya", "Er", ""], // hatalı: telefon yok
    ["Deniz", "AK", "0532 111 22 33"], // dosyada tekrar
    ["Oğuz", "Tan", "0505 777 88 99"], // kontenjan dışı
    ["İpek", "Su", "0505 777 66 55"], // kontenjan dışı
  ]);
  await page.getByLabel("Dosya seç").setInputFiles(file);

  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("heading", { name: "Önizleme" })).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Özet" }).getByRole("listitem")).toHaveText([
    "Eklenecek: 2",
    "Yeniden aktif edilecek: 1",
    "Zaten kayıtlı: 1",
    "Dosyada tekrar: 1",
    "Hatalı: 1",
    "Kontenjan dışı: 2",
  ]);
  await expect(dialog.getByRole("status")).toHaveText(/^3 kişi eklenecek\./);
  const quota = dialog.getByRole("region", { name: "Kontenjanı aşan satırlar (eklenmeyecek): 2" });
  await expect(quota.getByRole("listitem")).toHaveText([
    "Satır 8 Oğuz Tan · •••• 88 99",
    "Satır 9 İpek Su · •••• 66 55",
  ]);
  const invalid = dialog.getByRole("region", { name: "Hatalı satır (atlanacak): 1" });
  await expect(invalid).toContainText("Satır 6 Hülya Er");
  await expect(invalid).toContainText("Telefon yok ya da 4 haneden kısa");
  await expect(dialog.getByRole("region", { name: "Giriş çakışması: 1 satır" })).toContainText(
    "Satır 5 Kerem Kaya",
  );
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.screenshot({ path: info.outputPath("ice-aktarma-onizleme.png"), animations: "disabled" });

  // Önizleme hiçbir şey yazmadı
  expect(db.employees.filter((e) => e.firm_id === F.aksoy && e.is_active)).toHaveLength(5);
  // Rapor: eklenmeyen satırlar
  const report = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Eklenmeyen satırları indir" }).click();
  expect(await readDownload(await report)).toEqual([
    ["Satır", "Ad", "Soyad", "Son 4 hane", "Neden"],
    [6, "Hülya", "Er", null, "Telefon yok ya da 4 haneden kısa"],
    [7, "Deniz", "AK", "2233", "Dosyada daha önceki bir satırla aynı kişi"],
    [8, "Oğuz", "Tan", "8899", "Kontenjan doldu"],
    [9, "İpek", "Su", "6655", "Kontenjan doldu"],
  ]);

  await dialog.getByRole("button", { name: "3 kişiyi ekle" }).click();
  await expect(dialog.getByRole("status")).toHaveText("2 çalışan eklendi, 1 çalışan yeniden aktif edildi.");
  await dialog.getByRole("button", { name: "Kapat" }).first().click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Excel'den 2 çalışan eklendi, 1 çalışan yeniden aktif edildi." }),
  ).toBeVisible();
  await expect(rowOf(page, "Kerem Kaya")).toContainText("çakışıyor");
  await expect(page.getByRole("meter", { name: "Kontenjan" })).toHaveAttribute("aria-valuenow", "8");

  // Aynı satırlar iki çağrıda: önce deneme, sonra yazma
  const imports = m.calls.rpc.filter((c) => c.fn === "import_employees").map((c) => c.body);
  expect(imports.map((b) => b.p_dry_run)).toEqual([true, false]);
  expect(imports[1]!.p_rows).toEqual(imports[0]!.p_rows);
  expect(imports[0]!.p_firm_id).toBe(F.aksoy);
  expect(imports[0]!.p_rows).toEqual([
    { first_name: "Deniz", last_name: "Ak", last4: "2233" },
    { first_name: "Elif", last_name: "Demir", last4: "3390" },
    { first_name: "Ayşe", last_name: "Yılmaz", last4: "4521" },
    { first_name: "Kerem", last_name: "Kaya", last4: "0873" },
    { first_name: "Hülya", last_name: "Er", last4: "" },
    { first_name: "Deniz", last_name: "AK", last4: "2233" },
    { first_name: "Oğuz", last_name: "Tan", last4: "8899" },
    { first_name: "İpek", last_name: "Su", last4: "6655" },
  ]);
  // Tam telefon numarası hiçbir isteğin adresinde ya da gövdesinde yok (ayraçlar atılsa bile); dosya da
  // sunucuya gönderilmedi
  expect(m.bodies.length).toBeGreaterThan(0);
  for (const req of m.bodies) {
    const digits = req.replace(/\D/g, "");
    for (const full of ["5321112233", "5445553390", "5301234521", "5551230873", "5057778899", "5057776655"]) {
      expect(digits, req).not.toContain(full);
    }
    expect(req).not.toContain('"phone"');
    // .xlsx (zip) imzası: dosya sunucuya gönderilmedi
    expect(req.includes("PK\u0003\u0004")).toBe(false);
  }
});

test("300 satırlık dosya 10 saniyenin altında önizlenir", async ({ page }) => {
  const db = seed();
  db.firms[0]!.quota = 400;
  await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  const rows = Array.from({ length: 300 }, (_, i) => [
    `Ad${i}`,
    `Soyad${i}`,
    `0532 ${String(1000000 + i).slice(0, 3)} ${String(1000000 + i).slice(3)}`,
  ]);
  const file = await xlsx(rows);
  const start = Date.now();
  await page.getByLabel("Dosya seç").setInputFiles(file);
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("listitem").filter({ hasText: "Eklenecek: 300" })).toBeVisible({
    timeout: 10_000,
  });
  const elapsed = Date.now() - start;
  test.info().annotations.push({ type: "önizleme süresi", description: `${elapsed} ms` });
  expect(elapsed).toBeLessThan(10_000);
});

test("Excel hataları: başlık yok, boş dosya; anlaşılır mesaj, hiçbir istek gitmez", async ({ page }) => {
  const m = await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const input = page.getByLabel("Dosya seç");
  await input.focus();
  await input.setInputFiles(await xlsx([["Ayşe", "Yılmaz"]], ["İsim", "Soy"]));
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("alert")).toHaveText(
    "Başlık satırı bulunamadı. Şablondaki Ad, Soyad ve Telefon sütunlarını kullanın.",
  );
  await dialog.getByRole("button", { name: "Kapat" }).last().click();
  await expect(dialog).toBeHidden();
  await expect(input).toBeFocused();

  await input.setInputFiles({ name: "bos.xlsx", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(dialog.getByRole("alert")).toHaveText(
    "Dosya okunamadı. .xlsx biçiminde bir Excel dosyası seçin.",
  );
  expect(m.calls.rpc).toEqual([]);
});

test("pencere kapanır kapanmaz yeni dosya seçilirse yeni önizleme açık kalır (geç gelen kapanış olayı)", async ({
  page,
}) => {
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const input = page.getByLabel("Dosya seç");
  await input.setInputFiles(await xlsx([["Ayşe", "Yılmaz"]], ["İsim", "Soy"]));
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("alert")).toContainText("Başlık satırı bulunamadı.");
  // "Kapat" ve yeni dosya aynı görevde: yerel `close` olayı yeniden açılıştan sonra gelir
  await page.evaluate(async () => {
    const close = [...document.querySelectorAll<HTMLButtonElement>("dialog.emp-import button")].at(-1);
    close?.click();
    await new Promise((r) => queueMicrotask(() => r(null)));
    const file = document.querySelector<HTMLInputElement>('input[type="file"]');
    const dt = new DataTransfer();
    dt.items.add(new File(["x"], "bos.xlsx"));
    if (file) file.files = dt.files;
    file?.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(dialog.getByRole("alert")).toHaveText(
    "Dosya okunamadı. .xlsx biçiminde bir Excel dosyası seçin.",
  );
  await page.waitForTimeout(200);
  await expect(dialog).toBeVisible();
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("calisanlar.png"), fullPage: true, animations: "disabled" });
  await rowOf(page, "Selin Kaya").getByRole("button", { name: "Düzenle: Selin Kaya" }).click();
  await expect(page.getByRole("dialog", { name: "Çalışanı düzenle" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("calisan-duzenle.png"), animations: "disabled" });
});

// ---------------------------------------------------------------------------
// All firms (#101): cross-firm search on the server (`search_employees`)
// ---------------------------------------------------------------------------

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Tüm firmalarda ad veya soyad ara" });
const results = (page: Page) => page.getByRole("region", { name: "Arama sonuçları" });
const searches = (m: Awaited<ReturnType<typeof mockEmployees>>) =>
  m.calls.rpc.filter((c) => c.fn === "search_employees").map((c) => c.body);
const SEARCH_HINT = "En az 2 harf yazın. Ad ya da soyadın başından arar.";

/** `count` employees in Nova whose last name starts with "Bulut" (for paging). */
function withBulk(db: Db, count: number) {
  for (let i = 0; i < count; i++) {
    const n = String(i).padStart(4, "0");
    db.employees.push(emp(F.nova, `Kişi ${n}`, "Bulut", n, { is_active: i % 3 !== 0 }));
  }
  return db;
}

test("all firms: debounced server search from two letters, firm names in results, mode kept in the URL", async ({
  page,
}) => {
  const m = await mockEmployees(page, seed());
  await page.goto("/calisanlar");
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Firma" }).selectOption({ label: "Tüm firmalar" });
  await expect(page).toHaveURL(/\/calisanlar\?firma=tumu$/);
  await expect(page.getByRole("combobox", { name: "Firma" })).toHaveValue("tumu");
  const search = searchBox(page);
  await expect(search).toHaveAccessibleDescription(SEARCH_HINT);
  await expect(page.getByText(SEARCH_HINT)).toBeVisible();

  // One letter: nothing is sent
  await search.pressSequentially("y", { delay: 50 });
  await page.waitForTimeout(600);
  expect(searches(m)).toEqual([]);
  await expect(results(page)).toHaveCount(0);

  // Typing on: a single request once typing pauses
  await search.pressSequentially("ıl", { delay: 50 });
  await expect(results(page).getByRole("listitem")).toHaveCount(2);
  await expect(results(page).getByRole("listitem").nth(0)).toContainText("Can Yıldız");
  await expect(results(page).getByRole("listitem").nth(0)).toContainText("Nova Yazılım");
  await expect(results(page).getByRole("listitem").nth(1)).toContainText("Ayşe Yılmaz");
  await expect(results(page).getByRole("listitem").nth(1)).toContainText("Aksoy Lojistik");
  await expect(results(page).getByRole("listitem").nth(1)).toContainText("•••• 45 21");
  await expect(results(page).getByRole("status")).toHaveText("2 çalışan bulundu.");
  await expect(results(page).getByRole("button", { name: "Daha fazla yükle" })).toHaveCount(0);
  expect(searches(m)).toEqual([{ p_query: "yıl", p_limit: 50, p_offset: 0 }]);
  // The per-firm list is not downloaded in this mode
  const gets = m.calls.gets.length;
  await expect(page).toHaveURL(/\/calisanlar\?firma=tumu&ara=y%C4%B1l$/);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Reload keeps the mode and the search
  await page.reload();
  await expect(searchBox(page)).toHaveValue("yıl");
  await expect(results(page).getByRole("listitem")).toHaveCount(2);
  expect(m.calls.gets.length).toBe(gets);
});

test("all firms: switching the Firma select with the keyboard keeps focus on it and announces the mode", async ({
  page,
}) => {
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  const picker = page.getByRole("combobox", { name: "Firma" });
  await picker.focus();
  // "Tüm firmalar" is the option above the first firm
  await page.keyboard.press("ArrowUp");
  await expect(page).toHaveURL(/\/calisanlar\?firma=tumu$/);
  await expect(searchBox(page)).toBeVisible();
  await expect(picker).toBeFocused();
  await expect(page.locator("#emp-mode-status")).toHaveText(
    "Tüm firmalarda arama. Aramak için en az 2 harf yazın.",
  );

  await page.keyboard.press("ArrowDown");
  await expect(picker).toHaveValue(F.aksoy);
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  await expect(picker).toBeFocused();
  await expect(page.locator("#emp-mode-status")).toHaveText("Aksoy Lojistik çalışanları gösteriliyor.");
});

test("all firms: 1,200 matches are paged 50 at a time with Load more; focus moves to the first new row", async ({
  page,
}) => {
  const m = await mockEmployees(page, withBulk(seed(), 1200));
  await page.goto("/calisanlar?firma=tumu&ara=bulut");
  await expect(results(page).getByRole("listitem")).toHaveCount(50);
  await expect(results(page).getByRole("status")).toHaveText("İlk 50 çalışan gösteriliyor.");
  // Active employees first (server order), inactive ones marked
  await expect(results(page).getByRole("listitem").first()).not.toContainText("Pasif");
  const more = results(page).getByRole("button", { name: "Daha fazla yükle" });
  await more.click();
  await expect(results(page).getByRole("listitem")).toHaveCount(100);
  await expect(results(page).getByRole("status")).toHaveText("İlk 100 çalışan gösteriliyor.");
  await expect(results(page).getByRole("listitem").nth(50).getByRole("link")).toBeFocused();
  await more.click();
  await expect(results(page).getByRole("listitem")).toHaveCount(150);
  expect(searches(m)).toEqual([
    { p_query: "bulut", p_limit: 50, p_offset: 0 },
    { p_query: "bulut", p_limit: 50, p_offset: 50 },
    { p_query: "bulut", p_limit: 50, p_offset: 100 },
  ]);
  expect(m.calls.gets).toEqual([]);
  await expect(results(page).getByRole("status")).toHaveText("İlk 150 çalışan gösteriliyor.");

  // A failed page keeps the rows and focus on the button; retrying appends the page
  m.search.fail = true;
  await more.click();
  await expect(results(page).getByRole("alert")).toHaveText("Daha fazlası yüklenemedi. Tekrar deneyin.");
  await expect(results(page).getByRole("listitem")).toHaveCount(150);
  await expect(more).toBeFocused();
  m.search.fail = false;
  await more.click();
  await expect(results(page).getByRole("listitem")).toHaveCount(200);
  await expect(results(page).getByRole("alert")).toHaveCount(0);
});

test("all firms: a late Load more page never takes focus from the search field", async ({ page }) => {
  await mockEmployees(page, withBulk(seed(), 160));
  // Registered last, so it answers first: pages at a held offset wait until the test releases them
  const held = new Map<number, () => void>();
  const hold = (offset: number) => new Promise<void>((resolve) => held.set(offset, resolve));
  const gates = new Map([
    [50, hold(50)],
    [100, hold(100)],
  ]);
  await page.route(`${SUPABASE}/rest/v1/rpc/search_employees`, async (route) => {
    const offset = (route.request().postDataJSON() as { p_offset?: number }).p_offset ?? 0;
    await gates.get(offset);
    await route.fallback();
  });
  await page.goto("/calisanlar?firma=tumu&ara=bulut");
  await expect(results(page).getByRole("listitem")).toHaveCount(50);
  const more = results(page).getByRole("button", { name: "Daha fazla yükle" });

  // The user goes back to the field while the page loads: the rows are added, focus stays in the field
  await more.click();
  await searchBox(page).click();
  held.get(50)!();
  await expect(results(page).getByRole("listitem")).toHaveCount(100);
  await page.waitForTimeout(100);
  await expect(searchBox(page)).toBeFocused();

  // The user changes the search while the page loads: the late page is dropped and typing goes on
  await more.click();
  await searchBox(page).click();
  await searchBox(page).press("End");
  await searchBox(page).pressSequentially("x", { delay: 30 });
  await expect(results(page).getByRole("status")).toHaveText(
    "“bulutx” ile başlayan ad ya da soyad bulunamadı.",
  );
  held.get(100)!();
  await page.waitForTimeout(100);
  await searchBox(page).pressSequentially("y", { delay: 30 });
  await expect(searchBox(page)).toBeFocused();
  await expect(searchBox(page)).toHaveValue("bulutxy");
});

test("all firms: no match, a server error with retry, and back to the hint below two letters", async ({
  page,
}) => {
  const m = await mockEmployees(page, seed());
  await page.goto("/calisanlar?firma=tumu&ara=zz");
  await expect(results(page).getByRole("status")).toHaveText("“zz” ile başlayan ad ya da soyad bulunamadı.");

  m.search.fail = true;
  await searchBox(page).fill("kaya");
  await expect(results(page).getByRole("alert")).toHaveText("Arama yapılamadı. Bağlantınızı kontrol edin.");
  m.search.fail = false;
  await results(page).getByRole("button", { name: "Tekrar dene" }).click();
  await expect(results(page).getByRole("listitem")).toHaveCount(2);
  await expect(results(page).getByRole("heading", { name: "Arama sonuçları" })).toBeFocused();
  await expect(results(page).getByRole("listitem")).toContainText(["Mehmet Kaya", "Selin Kaya"]);

  await searchBox(page).fill("k");
  await expect(results(page)).toHaveCount(0);
  await expect(page.getByText(SEARCH_HINT)).toBeVisible();
  expect(searches(m).map((b) => b.p_query)).toEqual(["zz", "kaya", "kaya"]);
});

test("all firms: a result opens in its firm with the edit panel; Back returns to the search", async ({
  page,
}) => {
  const db = seed();
  await mockEmployees(page, db);
  const can = db.employees.find((e) => e.first_name === "Can")!;
  await page.goto("/calisanlar?firma=tumu&ara=can");
  await results(page).getByRole("link", { name: "Firmasında aç: Can Yıldız (Nova Yazılım)" }).click();

  const dialog = page.getByRole("dialog", { name: "Çalışanı düzenle" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Ad", { exact: true })).toHaveValue("Can");
  await expect(dialog.getByLabel("Soyad")).toHaveValue("Yıldız");
  // The one-shot parameter is dropped once used: a reload does not reopen the panel
  await expect(page).toHaveURL(new RegExp(`/calisanlar\\?firma=${F.nova}$`));
  expect(can.firm_id).toBe(F.nova);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("combobox", { name: "Firma" })).toHaveValue(F.nova);
  // The firm's list is filtered to the employee
  await expect(rowOf(page, "Can Yıldız")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Çalışan ara" })).toHaveValue("Can Yıldız");

  await page.goBack();
  await expect(page).toHaveURL(/\/calisanlar\?firma=tumu&ara=can$/);
  await expect(results(page).getByRole("listitem")).toHaveCount(1);
  // The user lands back on the results, not at the top of the page
  await expect(results(page).getByRole("heading", { name: "Arama sonuçları" })).toBeFocused();
});

test("all firms: a link to an employee no longer in the firm opens the list with a message, no panel", async ({
  page,
}) => {
  await mockEmployees(page, seed());
  await page.goto(`/calisanlar?firma=${F.nova}&calisan=00000000-0000-0000-0000-0000000fffff`);
  await expect(
    page.getByRole("alert").filter({ hasText: "Bağlantıdaki çalışan bu firmada bulunamadı." }),
  ).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Çalışanı düzenle" })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/calisanlar\\?firma=${F.nova}$`));
  await expect(rowOf(page, "Can Yıldız")).toBeVisible();
});

test("screenshots: all firms search (hint, results with Load more, failed Load more, no match, error)", async ({
  page,
}, info) => {
  const m = await mockEmployees(page, withBulk(seed(), 60));
  const shot = (name: string) =>
    page.screenshot({ path: info.outputPath(name), fullPage: true, animations: "disabled" });
  /** Long lists: the viewport around `target` (a full-page shot of 50 rows on a phone exceeds Chrome's limit). */
  const shotAt = async (name: string, target: ReturnType<Page["locator"]>) => {
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(name), animations: "disabled" });
  };
  await page.goto("/calisanlar?firma=tumu");
  await expect(page.getByText(SEARCH_HINT)).toBeVisible();
  await shot("all-firms-hint.png");
  await searchBox(page).fill("bulut");
  const more = results(page).getByRole("button", { name: "Daha fazla yükle" });
  await expect(more).toBeVisible();
  await page.screenshot({ path: info.outputPath("all-firms-results.png"), animations: "disabled" });
  await shotAt("all-firms-results-end.png", more);
  m.search.fail = true;
  await more.click();
  await expect(results(page).getByRole("alert")).toBeVisible();
  await shotAt("all-firms-more-error.png", more);
  m.search.fail = false;
  await searchBox(page).fill("zz");
  await expect(results(page).getByRole("status")).toContainText("bulunamadı");
  await shot("all-firms-empty.png");
  m.search.fail = true;
  await searchBox(page).fill("kaya");
  await expect(results(page).getByRole("alert")).toBeVisible();
  await shot("all-firms-error.png");
});

// ---------------------------------------------------------------------------
// Excel with a single name column (#101): the split is reviewed before writing
// ---------------------------------------------------------------------------

test("Excel with one name column: split shown per row, corrected inline, corrected names are written", async ({
  page,
}, info) => {
  const db = seed();
  db.firms[0]!.quota = 20;
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await page.getByLabel("Dosya seç").setInputFiles(
    await xlsx(
      [
        ["Ayşe Ak Yıldız", "0532 111 22 33"],
        ["Deniz Kara", "0544 555 66 77"],
        ["Ali Rıza Tan", "0505 777 88 99"],
      ],
      ["Ad Soyad", "Telefon"],
    ),
  );
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(dialog.getByRole("heading", { name: "Ad ve soyadı kontrol edin" })).toBeVisible();
  // Nothing is sent before the split is confirmed
  expect(m.calls.rpc).toEqual([]);

  const check = dialog.getByRole("region", { name: "Kontrol edilecek satırlar: 2" });
  const ayse = check.getByRole("group", { name: "Satır 2: Ayşe Ak Yıldız" });
  for (const label of ["Ad", "Soyad"])
    await expect(ayse.getByLabel(label, { exact: true })).toHaveAccessibleDescription(
      "İkiden fazla kelime: soyad iki kelime olabilir.",
    );
  await expect(ayse.getByLabel("Ad", { exact: true })).toHaveValue("Ayşe Ak");
  await expect(ayse.getByLabel("Soyad")).toHaveValue("Yıldız");
  await expect(check.getByRole("group", { name: "Satır 4: Ali Rıza Tan" }).getByLabel("Soyad")).toHaveValue(
    "Tan",
  );
  // Two-word rows are listed too, under a collapsed group
  await dialog.getByText("Diğer satır: 1").click();
  await expect(
    dialog.getByRole("group", { name: "Satır 3: Deniz Kara" }).getByLabel("Ad", { exact: true }),
  ).toHaveValue("Deniz");

  await ayse.getByLabel("Ad", { exact: true }).fill("Ayşe");
  await ayse.getByLabel("Soyad").fill(" Ak  Yıldız ");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.screenshot({ path: info.outputPath("import-name-split.png"), animations: "disabled" });

  await dialog.getByRole("button", { name: "Devam et" }).click();
  await expect(dialog.getByRole("heading", { name: "Önizleme" })).toBeFocused();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Eklenecek: 3" })).toBeVisible();

  // Back to the names: corrections are kept, and the check runs again
  await dialog.getByRole("button", { name: "Ad ve soyadı düzenle" }).click();
  await expect(dialog.getByRole("heading", { name: "Ad ve soyadı kontrol edin" })).toBeFocused();
  await expect(ayse.getByLabel("Ad", { exact: true })).toHaveValue("Ayşe");
  await expect(ayse.getByLabel("Soyad")).toHaveValue("Ak Yıldız");
  await dialog.getByRole("button", { name: "Devam et" }).click();
  await dialog.getByRole("button", { name: "3 kişiyi ekle" }).click();
  await expect(dialog.getByRole("status")).toHaveText("3 çalışan eklendi, 0 çalışan yeniden aktif edildi.");

  const imports = m.calls.rpc.filter((c) => c.fn === "import_employees").map((c) => c.body);
  expect(imports.map((b) => b.p_dry_run)).toEqual([true, true, false]);
  for (const body of imports)
    expect(body.p_rows).toEqual([
      { first_name: "Ayşe", last_name: "Ak Yıldız", last4: "2233" },
      { first_name: "Deniz", last_name: "Kara", last4: "6677" },
      { first_name: "Ali Rıza", last_name: "Tan", last4: "8899" },
    ]);
  expect(db.employees.find((e) => e.last_name === "Ak Yıldız")).toMatchObject({ first_name: "Ayşe" });
});

test("Excel name review at 390 px: a field focused with Tab is never under the panel footer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const db = seed();
  db.firms[0]!.quota = 40;
  await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const rows = Array.from({ length: 8 }, (_, i) => [`Ad${i} İkinci Soyad${i}`, `0532 111 22 ${10 + i}`]);
  await page.getByLabel("Dosya seç").setInputFiles(await xlsx(rows, ["Ad Soyad", "Telefon"]));
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  const footer = dialog.locator(".cma-panel__footer");
  const field = (line: number, label: "Ad" | "Soyad") =>
    dialog.getByRole("group", { name: `Satır ${line}: ` }).getByLabel(label, { exact: true });
  await field(2, "Ad").focus();
  for (let step = 0; step < rows.length * 2; step++) {
    if (step) await page.keyboard.press("Tab");
    const focused = await page.locator(":focus").boundingBox();
    const bar = await footer.boundingBox();
    expect(focused!.y + focused!.height, `focus step ${step}`).toBeLessThanOrEqual(bar!.y);
  }
  await expect(field(rows.length + 1, "Soyad")).toBeFocused();
});

test("Excel with one name column: a single-word cell is flagged and can be completed", async ({ page }) => {
  const db = seed();
  db.firms[0]!.quota = 20;
  const m = await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await page.getByLabel("Dosya seç").setInputFiles(
    await xlsx(
      [
        ["Kaya", "0532 111 22 33"],
        ["", "0532 999 88 77"],
      ],
      ["Adı Soyadı", "Cep telefonu"],
    ),
  );
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  await expect(
    dialog.getByRole("group", { name: "Satır 3:" }).getByLabel("Soyad"),
  ).toHaveAccessibleDescription("Ad ve soyad boş.");
  const kaya = dialog.getByRole("group", { name: "Satır 2: Kaya" });
  await expect(kaya.getByLabel("Ad", { exact: true })).toHaveAccessibleDescription(
    "Tek kelime: ad ya da soyad eksik.",
  );
  await expect(kaya.getByLabel("Ad", { exact: true })).toHaveValue("");
  await kaya.getByLabel("Ad", { exact: true }).fill("Oya");
  await dialog.getByRole("button", { name: "Devam et" }).click();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Eklenecek: 1" })).toBeVisible();
  expect(m.calls.rpc.find((c) => c.fn === "import_employees")?.body.p_rows).toEqual([
    { first_name: "Oya", last_name: "Kaya", last4: "2233" },
    { first_name: "", last_name: "", last4: "8877" },
  ]);
});

test("Excel name review: a failed check returns to the names with the corrections kept", async ({
  page,
}, info) => {
  const db = seed();
  db.firms[0]!.quota = 20;
  const m = await mockEmployees(page, db);
  let failures = 1;
  await page.route(`${SUPABASE}/rest/v1/rpc/import_employees`, (route) =>
    failures-- > 0 ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback(),
  );
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  await page
    .getByLabel("Dosya seç")
    .setInputFiles(await xlsx([["Ayşe Ak Yıldız", "0532 111 22 33"]], ["Ad Soyad", "Telefon"]));
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  const ayse = dialog.getByRole("group", { name: "Satır 2: Ayşe Ak Yıldız" });
  await ayse.getByLabel("Ad", { exact: true }).fill("Ayşe");
  await ayse.getByLabel("Soyad").fill("Ak Yıldız");
  await dialog.getByRole("button", { name: "Devam et" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.",
  );
  await expect(ayse.getByLabel("Ad", { exact: true })).toHaveValue("Ayşe");
  await expect(ayse.getByLabel("Soyad")).toHaveValue("Ak Yıldız");
  await page.screenshot({ path: info.outputPath("import-name-split-error.png"), animations: "disabled" });

  await dialog.getByRole("button", { name: "Devam et" }).click();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Eklenecek: 1" })).toBeVisible();
  expect(m.calls.rpc.filter((c) => c.fn === "import_employees").map((c) => c.body.p_rows)).toEqual([
    [{ first_name: "Ayşe", last_name: "Ak Yıldız", last4: "2233" }],
  ]);
});

test("Excel name review: a long flagged list renders 50 rows, the rest on request with focus on the first", async ({
  page,
}) => {
  const db = seed();
  db.firms[0]!.quota = 100;
  await mockEmployees(page, db);
  await page.goto(`/calisanlar?firma=${F.aksoy}`);
  const rows = Array.from({ length: 52 }, (_, i) => [`Ad${i} İkinci Soyad${i}`, `0532 111 ${1000 + i}`]);
  await page.getByLabel("Dosya seç").setInputFiles(await xlsx(rows, ["Ad Soyad", "Telefon"]));
  const dialog = page.getByRole("dialog", { name: "Excel'den içe aktar" });
  const check = dialog.getByRole("region", { name: "Kontrol edilecek satırlar: 52" });
  await expect(check.getByRole("group")).toHaveCount(50);
  await check.getByRole("button", { name: "Kalan 2 satırı göster" }).click();
  await expect(check.getByRole("group")).toHaveCount(52);
  await expect(
    check.getByRole("group", { name: "Satır 52: Ad50 İkinci Soyad50" }).getByLabel("Ad", { exact: true }),
  ).toBeFocused();
});
