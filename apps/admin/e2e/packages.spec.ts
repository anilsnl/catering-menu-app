import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page, Request } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";
import { isJpeg, isWebp, withoutWebpEncoder } from "./images.ts";

// Paketler ekranı (#13). Supabase taklidi testin kendi kayıtlarıyla (sonra kaydedilen önce eşleşir).

const ID = {
  standart: "11111111-0000-0000-0000-000000000001",
  premium: "11111111-0000-0000-0000-000000000002",
  diyet: "11111111-0000-0000-0000-000000000003",
  yeni: "11111111-0000-0000-0000-0000000000ff",
};

const CATEGORIES = [
  { id: 1, key: "soup", name_i18n: { tr: "Çorba", en: "Soup" }, sort: 1 },
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek", en: "Main course" }, sort: 2 },
  { id: 3, key: "side", name_i18n: { tr: "Yardımcı", en: "Side" }, sort: 3 },
  { id: 4, key: "dessert", name_i18n: { tr: "Tatlı / meyve", en: "Dessert / fruit" }, sort: 4 },
];

const rules = (...counts: number[]) =>
  counts
    .map((n, i) => ({ category_id: i + 1, option_count: n, pick_count: 1 }))
    .filter((r) => r.option_count > 0);

const PACKAGES = [
  {
    id: ID.standart,
    name_i18n: { tr: "Standart", en: "Standard" },
    description_i18n: { tr: "Günlük klasik ev yemekleri; 4 kategori, geniş seçenek." },
    cover_path: null,
    sort: 1,
    package_rules: rules(2, 3, 2, 2),
    firms: [
      { id: "f1", name: "Aksoy Lojistik" },
      { id: "f2", name: "Bereket Tekstil" },
      { id: "f3", name: "Doğa Ambalaj" },
    ],
  },
  {
    id: ID.premium,
    name_i18n: { tr: "Premium" },
    description_i18n: { tr: "Balık ve özel tabaklar, haftada iki şef yemeği." },
    cover_path: null,
    sort: 2,
    package_rules: rules(2, 4, 3, 3),
    firms: [
      { id: "f4", name: "Nova Yazılım" },
      { id: "f5", name: "Kuzey Mimarlık" },
    ],
  },
  {
    id: ID.diyet,
    name_i18n: { tr: "Diyet", en: "Diet" },
    description_i18n: { tr: "Düşük kalorili, sebze ağırlıklı; kızartma yok." },
    cover_path: null,
    sort: 3,
    package_rules: rules(1, 2, 2, 0),
    firms: [],
  },
];

type Call = { method: string; table: string; url: URL; body: unknown; request: Request };

/** Paket tabloları ve Storage taklidi. `deleteStatus`: paket silme yanıtı (409 → 23503). */
async function mockPackages(page: Page, opts: { deleteStatus?: number } = {}) {
  const calls: Call[] = [];
  const record = (request: Request, table: string) => {
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = null; // JSON olmayan gövde (Storage: ham görsel baytları)
    }
    const call = { method: request.method(), table, url: new URL(request.url()), body, request };
    calls.push(call);
    return call;
  };
  await page.route(`${SUPABASE}/rest/v1/categories*`, (route) => route.fulfill({ json: CATEGORIES }));
  await page.route(`${SUPABASE}/rest/v1/packages*`, async (route) => {
    const req = route.request();
    const call = record(req, "packages");
    if (call.method === "GET") return route.fulfill({ json: PACKAGES });
    if (call.method === "POST") return route.fulfill({ status: 201, json: { id: ID.yeni } });
    if (call.method === "PATCH") return route.fulfill({ status: 204, body: "" });
    if (call.method === "DELETE") {
      const status = opts.deleteStatus ?? 204;
      return status === 409
        ? route.fulfill({
            status,
            json: {
              code: "23503",
              message: 'update or delete on table "packages" violates foreign key constraint',
              details: 'Key is still referenced from table "firms".',
              hint: null,
            },
          })
        : route.fulfill({ status, body: "" });
    }
    return route.fulfill({ status: 405, body: "" });
  });
  await page.route(`${SUPABASE}/rest/v1/package_rules*`, async (route) => {
    record(route.request(), "package_rules");
    return route.fulfill({ status: route.request().method() === "POST" ? 201 : 204, body: "" });
  });
  await page.route(`${SUPABASE}/storage/v1/object/packages/**`, async (route) => {
    const req = route.request();
    const call = record(req, "storage");
    const path = call.url.pathname.replace("/storage/v1/object/packages/", "");
    return route.fulfill({ json: { Key: `packages/${path}`, Id: path } });
  });
  return calls;
}

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) <= 720;

/** Masaüstünde sağdaki panel, telefonda alt sayfa. */
const editor = (page: Page) =>
  isMobile(page)
    ? page.getByRole("dialog")
    : page.getByRole("complementary", { name: /^(Paket ayarları|Package settings)$/ });

const card = (page: Page, name: string) =>
  page
    .getByRole("list", { name: /^(Paket listesi|Package list)$/ })
    .getByRole("button", { name: new RegExp(`^${name}\\b`) });

async function open(page: Page, name: string) {
  await card(page, name).click();
  const panel = editor(page);
  await expect(panel.getByRole("heading", { name: `${name} paket` })).toBeVisible();
  return panel;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

test("paket kartları kapak, firma sayısı ve kural özetiyle listelenir; erişilebilir", async ({ page }) => {
  await mockPackages(page);
  await page.goto("/paketler");
  await expect(page.getByRole("heading", { level: 1, name: "Paketler" })).toBeVisible();
  await expect(page.getByText("Her firma tek bir pakete bağlıdır")).toBeVisible();

  const standart = card(page, "Standart");
  await expect(standart).toContainText("3 firma");
  await expect(standart).toContainText("9 seçenek / gün · 4 kategori");
  await expect(card(page, "Diyet")).toContainText("0 firma");
  await expect(card(page, "Diyet")).toContainText("5 seçenek / gün · 3 kategori");

  if (isMobile(page)) {
    // Telefonda panel dokununca alt sayfa olarak açılır
    await expect(page.getByRole("dialog")).toBeHidden();
  } else {
    // Masaüstünde ilk paket seçili gelir
    await expect(standart).toHaveAttribute("aria-pressed", "true");
    await expect(editor(page).getByRole("heading", { name: "Standart paket" })).toBeVisible();
  }
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  const panel = await open(page, "Premium");
  await expect(card(page, "Premium")).toHaveAttribute("aria-pressed", "true");
  const rulesGroup = panel.getByRole("group", { name: "Ana yemek" });
  await expect(rulesGroup.getByRole("status")).toHaveText("4 seçenek");
  await expect(
    panel.getByRole("list", { name: "Bu paketi kullanan firmalar" }).getByRole("listitem"),
  ).toContainText([
    // Ada göre sıralı
    "Kuzey Mimarlık",
    "Nova Yazılım",
  ]);
  await expect(panel.getByRole("link", { name: "Bu haftanın menüsünü aç" })).toHaveAttribute(
    "href",
    `/haftalik-menu?paket=${ID.premium}`,
  );
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("kural değişince paket ve kurallar kaydedilir; 0 olan kategori kuraldan silinir", async ({ page }) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Premium");

  await panel.getByRole("button", { name: "Ana yemek: seçeneği artır" }).click();
  const dessert = panel.getByRole("group", { name: "Tatlı / meyve" });
  for (let i = 0; i < 3; i++) await dessert.getByRole("button", { name: /seçeneği azalt/ }).click();
  await expect(dessert.getByRole("status")).toHaveText("Yok");
  await expect(
    panel.getByRole("listitem").filter({ has: page.getByRole("group", { name: "Tatlı / meyve" }) }),
  ).toContainText("Bu pakette sunulmuyor");
  await expect(dessert.getByRole("button", { name: /seçeneği azalt/ })).toBeDisabled();

  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();

  const patch = calls.find((c) => c.table === "packages" && c.method === "PATCH");
  expect(patch?.url.searchParams.get("id")).toBe(`eq.${ID.premium}`);
  expect(patch?.body).toEqual({
    name_i18n: { tr: "Premium" },
    description_i18n: { tr: "Balık ve özel tabaklar, haftada iki şef yemeği." },
    cover_path: null,
  });
  const upsert = calls.find((c) => c.table === "package_rules" && c.method === "POST");
  expect(upsert?.url.searchParams.get("on_conflict")).toBe("package_id,category_id");
  expect(upsert?.request.headers()["prefer"]).toContain("resolution=merge-duplicates");
  expect(upsert?.body).toEqual([
    { package_id: ID.premium, category_id: 1, option_count: 2, pick_count: 1 },
    { package_id: ID.premium, category_id: 2, option_count: 5, pick_count: 1 },
    { package_id: ID.premium, category_id: 3, option_count: 3, pick_count: 1 },
  ]);
  const del = calls.find((c) => c.table === "package_rules" && c.method === "DELETE");
  expect(del?.url.searchParams.get("package_id")).toBe(`eq.${ID.premium}`);
  expect(del?.url.searchParams.get("category_id")).toBe("in.(4)");

  // Kart özeti yeni kurala göre
  await expect(card(page, "Premium")).toContainText("10 seçenek / gün · 3 kategori");
});

test("yeni paket: yalnızca varsayılan dilin adı zorunlu; dil sekmeleri; kurallar yazılır", async ({
  page,
}) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  await page.getByRole("button", { name: "Yeni paket" }).click();
  const panel = editor(page);
  await expect(panel.getByRole("heading", { name: "Yeni paket" })).toBeVisible();

  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByText("Paket adı zorunlu (Türkçe).")).toBeVisible();
  await expect(panel.getByLabel("Paket adı")).toHaveAttribute("aria-invalid", "true");
  await expect(panel.getByLabel("Paket adı")).toBeFocused();
  expect(calls.filter((c) => c.method !== "GET")).toEqual([]);

  // İkinci dil isteğe bağlı: önce İngilizce sekmesinde ad yazılsa da Türkçe ad zorunlu
  await panel.getByRole("radio", { name: "English" }).check();
  await expect(panel.getByLabel("Paket adı")).toHaveAttribute("lang", "en");
  await panel.getByLabel("Paket adı").fill("Vegan");
  await panel.getByRole("radio", { name: "Türkçe" }).check();
  await panel.getByLabel("Paket adı").fill("Vegan paket");
  await panel.getByLabel("Açıklama").fill("Hayvansal ürün yok.");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();

  const insert = calls.find((c) => c.table === "packages" && c.method === "POST");
  expect(insert?.body).toEqual({
    name_i18n: { tr: "Vegan paket", en: "Vegan" },
    description_i18n: { tr: "Hayvansal ürün yok." },
    cover_path: null,
  });
  const upsert = calls.find((c) => c.table === "package_rules" && c.method === "POST");
  expect(upsert?.body).toEqual(
    [1, 2, 3, 4].map((category_id) => ({ package_id: ID.yeni, category_id, option_count: 1, pick_count: 1 })),
  );
  await expect(card(page, "Vegan paket")).toContainText("4 seçenek / gün · 4 kategori");
  await expect(card(page, "Vegan paket")).toHaveAttribute("aria-pressed", "true");
  // Kayıttan sonra ikinci kayıt aynı paketi günceller (yeni paket açmaz)
  await panel.getByLabel("Açıklama").fill("Hayvansal ürün içermez.");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect.poll(() => calls.filter((c) => c.table === "packages" && c.method === "PATCH").length).toBe(1);
  expect(calls.filter((c) => c.table === "packages" && c.method === "POST")).toHaveLength(1);
});

/** Test görseli: 1600×1000 PNG (geniş; 4:3'e kırpılır). */
async function coverPng(page: Page) {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 1000;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 1600, 1000);
    g.addColorStop(0, "#1f2a14");
    g.addColorStop(1, "#8fa845");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1600, 1000);
    ctx.fillStyle = "#eee9e0";
    ctx.beginPath();
    ctx.arc(800, 500, 320, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL("image/png").split(",")[1]!;
  });
  return { name: "diyet.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
}

const storagePath = (c: Call) => c.url.pathname.replace("/storage/v1/object/packages/", "");

test("kapak görseli tarayıcıda üç boyutta WebP'ye çevrilip içerik anahtarıyla yüklenir", async ({ page }) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Diyet");
  const file = await coverPng(page);
  await panel.getByLabel("Görsel seç").setInputFiles(file);
  await expect(panel.getByRole("status").filter({ hasText: "Görsel yüklendi" })).toBeVisible();

  const uploads = calls.filter((c) => c.table === "storage");
  expect(uploads.map((c) => c.method)).toEqual(["POST", "POST", "POST"]);
  const key = storagePath(uploads[0]!).split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  expect(uploads.map(storagePath).sort()).toEqual([`${key}/1200.webp`, `${key}/400.webp`, `${key}/800.webp`]);
  const limits: Record<string, number> = { "400.webp": 30_000, "800.webp": 100_000, "1200.webp": 250_000 };
  for (const u of uploads) {
    // Ham gövde (multipart değil): Storage önbellek başlığını olduğu gibi saklar
    const body = u.request.postDataBuffer()!;
    expect(u.request.headers()["content-type"]).toBe("image/webp");
    expect(u.request.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(isWebp(body)).toBe(true);
    expect(body.length).toBeLessThanOrEqual(limits[storagePath(u).split("/")[1]!]!);
    expect(u.request.headers()["x-upsert"]).toBe("true");
  }
  await expect(panel.getByRole("img", { name: "Diyet paketinin kapak görseli" })).toBeVisible();

  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();
  const patch = calls.find((c) => c.table === "packages" && c.method === "PATCH");
  expect((patch?.body as { cover_path: string }).cover_path).toBe(key);

  // Aynı görsel aynı anahtarı verir
  await panel.getByLabel("Görseli değiştir").setInputFiles({ ...file, name: "yine.png" });
  await expect.poll(() => calls.filter((c) => c.table === "storage").length).toBe(6);
  expect(
    calls
      .filter((c) => c.table === "storage")
      .slice(3)
      .map((c) => storagePath(c).split("/")[0]),
  ).toEqual([key, key, key]);
});

test("WebP üretemeyen tarayıcıda (Safari) kapak JPEG olarak yüklenir ve kaydedilir", async ({ page }) => {
  await withoutWebpEncoder(page);
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Diyet");
  await panel.getByLabel("Görsel seç").setInputFiles(await coverPng(page));
  await expect(panel.getByRole("status").filter({ hasText: "Görsel yüklendi" })).toBeVisible();
  await expect(panel.getByRole("alert")).toHaveCount(0);

  const uploads = calls.filter((c) => c.table === "storage");
  const key = storagePath(uploads[0]!).split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}-jpg$/);
  expect(uploads.map(storagePath).sort()).toEqual([`${key}/1200.jpg`, `${key}/400.jpg`, `${key}/800.jpg`]);
  for (const u of uploads) {
    expect(u.request.headers()["content-type"]).toBe("image/jpeg");
    expect(u.request.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(isJpeg(u.request.postDataBuffer()!)).toBe(true);
  }
  await expect(panel.getByRole("img", { name: "Diyet paketinin kapak görseli" })).toBeVisible();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();
  const patch = calls.find((c) => c.table === "packages" && c.method === "PATCH");
  expect((patch?.body as { cover_path: string }).cover_path).toBe(key);
});

test("görsel olmayan dosya reddedilir, yükleme yapılmaz", async ({ page }) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Diyet");
  await panel.getByLabel("Görsel seç").setInputFiles({
    name: "menu.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });
  await expect(panel.getByRole("alert")).toHaveText("Bu dosya açılamadı. JPG, PNG ya da WebP görsel seç.");
  expect(calls.filter((c) => c.table === "storage")).toEqual([]);
});

test("firması olan paket silinemez: anlaşılır mesaj, silme isteği gitmez", async ({ page }) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Standart");
  await panel.getByRole("button", { name: "Paketi sil" }).click();
  await expect(panel.getByRole("alert")).toHaveText(
    "Bu paketi kullanan firmalar var, bu yüzden silinemez. Önce firmaları Firmalar ekranından başka pakete taşı.",
  );
  await expect(panel.getByRole("link", { name: "Firmayı başka pakete taşı" })).toHaveAttribute(
    "href",
    "/firmalar",
  );
  expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);
  await expect(card(page, "Standart")).toBeVisible();
});

test("sunucu silmeyi reddederse (23503, araya firma eklenmiş) aynı mesaj; paket kalır", async ({ page }) => {
  const calls = await mockPackages(page, { deleteStatus: 409 });
  await page.goto("/paketler");
  const panel = await open(page, "Diyet");
  await panel.getByRole("button", { name: "Paketi sil" }).click();
  await expect(panel.getByText(/Diyet paketi silinsin mi\?/)).toBeVisible();
  await panel.getByRole("button", { name: "Evet, sil" }).click();
  await expect(panel.getByRole("alert")).toHaveText(/Bu paketi kullanan firmalar var/);
  const del = calls.find((c) => c.table === "packages" && c.method === "DELETE");
  expect(del?.url.searchParams.get("id")).toBe(`eq.${ID.diyet}`);
  await expect(card(page, "Diyet")).toBeVisible();
});

test("firmasız paket onayla silinir; vazgeçilebilir", async ({ page }) => {
  const calls = await mockPackages(page);
  await page.goto("/paketler");
  const panel = await open(page, "Diyet");
  await panel.getByRole("button", { name: "Paketi sil" }).click();
  await panel.getByRole("button", { name: "Vazgeç" }).click();
  expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);

  await panel.getByRole("button", { name: "Paketi sil" }).click();
  await panel.getByRole("button", { name: "Evet, sil" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Diyet paketi silindi." })).toBeVisible();
  await expect(card(page, "Diyet")).toHaveCount(0);
  expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
});

test("İngilizce arayüz: paket adı ve kategoriler içerik dilinde, eksik dil varsayılana düşer", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "en"));
  await mockPackages(page);
  await page.goto("/paketler");
  await expect(page.getByRole("heading", { level: 1, name: "Packages" })).toBeVisible();
  await expect(card(page, "Standard")).toContainText("3 companies");
  // Premium'un İngilizce adı yok: Türkçe ada düşer
  await expect(card(page, "Premium")).toBeVisible();
  await card(page, "Standard").click();
  await expect(editor(page).getByRole("group", { name: "Main course" })).toBeVisible();
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockPackages(page);
  await page.goto("/paketler");
  await expect(card(page, "Standart")).toBeVisible();
  await page.screenshot({ path: info.outputPath("paketler.png"), fullPage: true });
  await open(page, "Premium");
  await page.screenshot({ path: info.outputPath("paket-panel.png"), fullPage: !isMobile(page) });
  await editor(page).getByRole("button", { name: "Paketi sil" }).click();
  await page.screenshot({ path: info.outputPath("paket-silinemez.png"), fullPage: !isMobile(page) });
});
