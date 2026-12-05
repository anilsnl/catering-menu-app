// #12 Yemek kütüphanesi: liste, arama, filtre, fotoğraflı ekleme, düzenleme ve pasife alma.
// Supabase REST ve Storage bu dosyadaki route'larla taklit edilir (fixtures.ts'tekinden önce eşleşir).
import { deflateSync, crc32 } from "node:zlib";
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page, Route } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";
import { bigPhotoJpeg, isJpeg, isWebp, withoutWebpEncoder } from "./images.ts";

// ---------------------------------------------------------------------------
// Test verisi
// ---------------------------------------------------------------------------

/** Tenant saat diliminde bugünden `offset` gün sonrası (`YYYY-MM-DD`). */
function day(offset: number) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

const KEY_SOUP = "0123456789abcdef0123456789abcdef";
const KEY_KOFTE = "fedcba9876543210fedcba9876543210";

const CATEGORIES = [
  { id: 1, key: "soup", name_i18n: { tr: "Çorba", en: "Soup" }, sort: 1 },
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek", en: "Main course" }, sort: 2 },
  { id: 3, key: "side", name_i18n: { tr: "Yardımcı", en: "Side" }, sort: 3 },
  { id: 4, key: "dessert", name_i18n: { tr: "Tatlı / meyve", en: "Dessert / fruit" }, sort: 4 },
];

type Dish = {
  id: string;
  category_id: number;
  name_i18n: Record<string, string>;
  description_i18n: Record<string, string>;
  allergens: string[];
  tags: string[];
  image_path: string | null;
  is_active: boolean;
};
const dish = (id: string, category_id: number, tr: string, over: Partial<Dish> = {}): Dish => ({
  id,
  category_id,
  name_i18n: { tr },
  description_i18n: {},
  allergens: [],
  tags: [],
  image_path: null,
  is_active: true,
  ...over,
});

const DISHES: Dish[] = [
  dish("d1", 1, "Mercimek çorbası", {
    tags: ["vegetarian", "vegan"],
    image_path: KEY_SOUP,
    name_i18n: { tr: "Mercimek çorbası", en: "Lentil soup" },
    description_i18n: { tr: "Kırmızı mercimek, havuç, soğan." },
  }),
  dish("d2", 4, "Sütlaç", { tags: ["vegetarian"], allergens: ["milk"] }),
  dish("d3", 2, "İzmir köfte", { image_path: KEY_KOFTE, allergens: ["gluten"] }),
  dish("d4", 2, "Kuru fasulye", { is_active: false }),
  dish("d5", 3, "Pirinç pilavı", { tags: ["vegetarian", "gluten_free"] }),
  dish("d6", 1, "Tarhana", { tags: ["spicy"] }),
];
const LAST_USED = [
  { dish_id: "d1", last_day: day(-1) },
  { dish_id: "d2", last_day: day(3) },
  { dish_id: "d4", last_day: "2025-03-10" },
];

/** Bağımlılıksız PNG üretici (yükleme kaynağı ve Storage'dan dönen görseller için). */
function png(width: number, height: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      // Tabağa benzer sıcak bir gradyan ve ortada daire
      const inside = (x - width / 2) ** 2 + (y - height / 2) ** 2 < (Math.min(width, height) / 3) ** 2;
      raw[row + 1 + x * 3] = inside ? 200 : 60 + (x * 120) / width;
      raw[row + 2 + x * 3] = inside ? 120 : 40 + (y * 60) / height;
      raw[row + 3 + x * 3] = inside ? 40 : 30;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const PUBLIC_IMAGE = png(120, 120);

type Upload = { path: string; contentType: string; cacheControl: string; body: Buffer; auth: boolean };
type Write = { method: string; url: URL; body: Record<string, unknown> };

/** A `dish_future_usage` row (#80). */
type Usage = {
  day: string;
  package_id: string;
  package_name_i18n: Record<string, string>;
  published: boolean;
  locked: boolean;
  selections: number;
};
type Rpc = { fn: string; body: Record<string, unknown> };

/** Kütüphane taklidi: listeler, yazmaları ve yüklemeleri kaydeder. */
async function mockLibrary(
  page: Page,
  opts: {
    failWrite?: boolean;
    failLoadOnce?: boolean;
    /** Upcoming usage per dish id (#80); dishes not listed have none. */
    usage?: Record<string, Usage[]>;
    /** When set, the next `deactivate_dish` call fails once with this response. */
    failDeactivateOnce?: { status: number; body: Record<string, unknown> };
  } = {},
) {
  const dishes = structuredClone(DISHES);
  const writes: Write[] = [];
  const uploads: Upload[] = [];
  const methods: string[] = [];
  const rpc: Rpc[] = [];
  /** Request order, e.g. "PATCH dishes", "rpc deactivate_dish". */
  const order: string[] = [];
  let failDeactivate = opts.failDeactivateOnce;
  let failLoad = opts.failLoadOnce ?? false;
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route(`${SUPABASE}/rest/v1/categories*`, (r) => json(r, 200, CATEGORIES));
  await page.route(`${SUPABASE}/rest/v1/dish_last_used*`, (r) => json(r, 200, LAST_USED));
  await page.route(`${SUPABASE}/rest/v1/dishes*`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    methods.push(req.method());
    if (req.method() === "GET") {
      if (failLoad) {
        failLoad = false;
        return json(route, 500, { message: "boom" });
      }
      return json(route, 200, dishes);
    }
    const body = req.postDataJSON() as Record<string, unknown>;
    writes.push({ method: req.method(), url, body });
    order.push(`${req.method()} dishes`);
    if (opts.failWrite) return json(route, 500, { message: "boom" });
    if (req.method() === "POST") {
      const row = { id: "d-yeni", ...body } as Dish;
      dishes.push(row);
      return json(route, 201, row);
    }
    if (req.method() === "PATCH") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const row = dishes.find((d) => d.id === id);
      if (!row) return json(route, 406, {});
      Object.assign(row, body);
      return json(route, 200, row);
    }
    return json(route, 405, {});
  });
  await page.route(`${SUPABASE}/storage/v1/object/dishes/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/storage/v1/object/dishes/", "");
    uploads.push({
      path,
      contentType: req.headers()["content-type"] ?? "",
      cacheControl: req.headers()["cache-control"] ?? "",
      body: req.postDataBuffer() ?? Buffer.alloc(0),
      auth: (req.headers()["authorization"] ?? "").startsWith("Bearer "),
    });
    return json(route, 200, { Id: path, Key: `dishes/${path}` });
  });
  await page.route(`${SUPABASE}/storage/v1/object/public/dishes/**`, (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: PUBLIC_IMAGE }),
  );
  // #80: usage preview and single-transaction deactivation. The server rules are covered by pgTAP; this mock
  // only derives the result counts from the usage rows.
  await page.route(`${SUPABASE}/rest/v1/rpc/*`, async (route) => {
    const req = route.request();
    const fn = new URL(req.url()).pathname.split("/").pop() ?? "";
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    rpc.push({ fn, body });
    order.push(`rpc ${fn}`);
    const id = String(body.p_dish_id);
    const usage = opts.usage?.[id] ?? [];
    if (fn === "dish_future_usage") return json(route, 200, usage);
    if (fn === "deactivate_dish") {
      if (failDeactivate) {
        const { status, body: error } = failDeactivate;
        failDeactivate = undefined;
        return json(route, status, error);
      }
      const row = dishes.find((d) => d.id === id);
      if (!row) return json(route, 400, { code: "P0001", hint: "not_found", message: "Dish not found" });
      row.is_active = false;
      const open = usage.filter((u) => !u.locked);
      const remove = body.p_remove_from_menus === true;
      return json(route, 200, {
        removed_items: remove ? open.length : 0,
        removed_selections: remove ? open.reduce((n, u) => n + u.selections, 0) : 0,
        kept_locked: usage.length - open.length,
      });
    }
    return route.fallback();
  });
  return { writes, uploads, methods, rpc, order };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

const activeSection = (page: Page) => page.getByRole("region", { name: "Aktif yemekler" });
const inactiveSection = (page: Page) => page.getByRole("region", { name: "Pasif yemekler" });
const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

// ---------------------------------------------------------------------------

test("liste: fotoğraflı kartlar, yer tutucu, son menü ve ayrı pasif bölümü; erişilebilir", async ({
  page,
}) => {
  await mockLibrary(page);
  await page.goto("/yemekler");
  await expect(page.getByRole("heading", { level: 1, name: "Yemek Kütüphanesi" })).toBeVisible();
  await expect(page.getByText("6 yemek · 4 kategori")).toBeVisible();

  // Fotoğraflı kart Storage'dan WebP anahtarıyla, fotoğrafsız kart tabak yer tutucusuyla
  await expect(card(page, "Mercimek çorbası").locator("img")).toHaveAttribute(
    "src",
    `${SUPABASE}/storage/v1/object/public/dishes/${KEY_SOUP}/400.webp`,
  );
  await expect(card(page, "Sütlaç").locator("img")).toHaveCount(0);
  await expect(card(page, "Sütlaç").locator(".cma-dish--placeholder")).toBeVisible();

  // Kategori, son menü ve etiketler
  await expect(card(page, "Mercimek çorbası")).toContainText("Çorba · Son menü: dün");
  await expect(card(page, "Sütlaç")).toContainText("Son menü: 3 gün sonra");
  await expect(card(page, "Pirinç pilavı")).toContainText("Henüz menüde yok");
  await expect(card(page, "Mercimek çorbası").getByText("Vegan")).toBeAttached();

  // Pasif yemek ayrı bölümde, rozetle; aktif listede yok
  await expect(activeSection(page).getByRole("listitem")).toHaveCount(5);
  await expect(activeSection(page)).not.toContainText("Kuru fasulye");
  await expect(inactiveSection(page).getByRole("listitem")).toHaveText([/Kuru fasulye.*Pasif/]);
  await expect(inactiveSection(page)).toContainText("geçmiş menülerde görünmeye devam eder");

  expect(await hasHorizontalScroll(page)).toBe(false);
  expect(axeSummary(await axe(page))).toEqual([]);
});

test('arama Türkçe karakterden bağımsız ("sutlac" → "Sütlaç"); kategori filtresi', async ({ page }) => {
  await mockLibrary(page);
  await page.goto("/yemekler");
  const search = page.getByRole("searchbox", { name: "Yemek ara" });

  await search.fill("sutlac");
  await expect(activeSection(page).getByRole("listitem")).toHaveText([/Sütlaç/]);
  await expect(page.getByRole("status").filter({ hasText: "gösteriliyor" })).toHaveText(
    "1 yemek gösteriliyor",
  );
  await search.fill("IZMIR");
  await expect(activeSection(page).getByRole("listitem")).toHaveText([/İzmir köfte/]);
  await search.fill("lentil");
  await expect(activeSection(page).getByRole("listitem")).toHaveText([/Mercimek/]);
  await search.fill("yokboyleyemek");
  await expect(page.getByText("Aramana uyan yemek yok.")).toBeVisible();
  await search.fill("");

  const filter = page.getByRole("group", { name: "Kategori" });
  await filter.getByRole("button", { name: "Ana yemek" }).click();
  await expect(filter.getByRole("button", { name: "Ana yemek" })).toHaveAttribute("aria-pressed", "true");
  await expect(activeSection(page).getByRole("listitem")).toHaveText([/İzmir köfte/]);
  await expect(inactiveSection(page).getByRole("listitem")).toHaveText([/Kuru fasulye/]);
  await filter.getByRole("button", { name: "Tümü" }).click();
  await expect(activeSection(page).getByRole("listitem")).toHaveCount(5);
});

test("yeni yemek fotoğrafla eklenir: kırpılır, WebP üç boyut, içerik hash'i anahtar", async ({ page }) => {
  const m = await mockLibrary(page);
  await page.goto("/yemekler");
  await page.getByRole("button", { name: "Yeni yemek" }).click();
  const panel = page.getByRole("dialog", { name: "Yeni yemek" });
  await expect(panel).toBeVisible();

  // Zorunlu alan: yalnızca varsayılan dilde ad; hata alana bağlı ve odak alanda
  await panel.getByRole("button", { name: "Kütüphaneye ekle" }).click();
  const nameTr = panel.getByLabel("Yemek adı (Türkçe)");
  await expect(nameTr).toHaveAttribute("aria-invalid", "true");
  await expect(panel.getByText("Yemek adını Türkçe olarak yaz.")).toBeVisible();
  await expect(nameTr).toBeFocused();
  await expect(panel.getByRole("alert").filter({ hasText: "Kategori seç." })).toBeVisible();
  expect(m.writes).toEqual([]);

  // Fotoğraf: küçük olan reddedilir, uygun olan kırpılır
  let chooser = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "Fotoğraf seç" }).click();
  await (await chooser).setFiles({ name: "kucuk.png", mimeType: "image/png", buffer: png(600, 500) });
  await expect(panel.getByRole("alert").filter({ hasText: "çok küçük" })).toHaveText(
    "Görsel çok küçük (500 px). Kısa kenarı en az 800 px olmalı.",
  );

  chooser = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "Fotoğraf seç" }).click();
  await (await chooser).setFiles({ name: "tavuk.png", mimeType: "image/png", buffer: png(1000, 800) });
  await expect(panel.getByRole("img", { name: "Fotoğraf önizlemesi" })).toBeVisible();
  await panel.getByRole("button", { name: "Kırp" }).click();
  const zoom = panel.getByRole("slider", { name: "Yakınlaştırma" });
  await zoom.focus();
  await page.keyboard.press("ArrowRight");
  await expect(zoom).toHaveValue("1.05");

  await nameTr.fill("Fırında sebzeli tavuk");
  await panel.getByRole("radio", { name: "English" }).check();
  await panel.getByLabel("Yemek adı (English)").fill("Baked chicken with vegetables");
  await panel.getByRole("radio", { name: "Türkçe" }).check();
  await panel.getByRole("radio", { name: "Ana yemek" }).check();
  await expect(panel.getByText("Kategori seç.")).toBeHidden();
  await panel.getByRole("switch", { name: "Glutensiz" }).check();
  await panel.getByLabel("İçerik / alerjen notu (Türkçe)").fill("Tavuk but, kabak, havuç, patates.");
  await panel.getByRole("checkbox", { name: "Süt içerir" }).check();
  await panel.getByRole("button", { name: "Kütüphaneye ekle" }).click();

  await expect(panel).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "eklendi" })).toHaveText(
    "Fırında sebzeli tavuk kütüphaneye eklendi.",
  );

  // Storage: <hash>/{1200,800,400}.webp, gerçek WebP (ham gövde), oturumla, boyut hedefleri içinde,
  // bir yıllık değişmez önbellek başlığıyla
  expect(m.uploads.map((u) => u.path.split("/")[1]).sort()).toEqual(["1200.webp", "400.webp", "800.webp"]);
  const key = m.uploads[0]!.path.split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  const limits: Record<string, number> = { "400.webp": 30_000, "800.webp": 100_000, "1200.webp": 250_000 };
  for (const u of m.uploads) {
    expect(u.path.startsWith(`${key}/`)).toBe(true);
    expect(u.contentType).toBe("image/webp");
    expect(u.cacheControl).toBe("public, max-age=31536000, immutable");
    expect(u.auth).toBe(true);
    expect(isWebp(u.body)).toBe(true);
    expect(u.body.length).toBeLessThanOrEqual(limits[u.path.split("/")[1]!]!);
  }

  // Veritabanı satırı: anahtar = hash, boş diller atılır
  expect(m.writes).toHaveLength(1);
  expect(m.writes[0]!.method).toBe("POST");
  expect(m.writes[0]!.body).toEqual({
    category_id: 2,
    name_i18n: { tr: "Fırında sebzeli tavuk", en: "Baked chicken with vegetables" },
    description_i18n: { tr: "Tavuk but, kabak, havuç, patates." },
    tags: ["gluten_free"],
    allergens: ["milk"],
    image_path: key,
    is_active: true,
  });

  const added = card(page, "Fırında sebzeli tavuk");
  await expect(added.locator("img")).toHaveAttribute("src", new RegExp(`/dishes/${key}/400\\.webp$`));
  await expect(added).toContainText("Ana yemek · Henüz menüde yok");
});

/** Yeni yemeği verilen fotoğrafla ekler (ad ve kategori zorunlu). */
async function addWithPhoto(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto("/yemekler");
  await page.getByRole("button", { name: "Yeni yemek" }).click();
  const panel = page.getByRole("dialog", { name: "Yeni yemek" });
  const chooser = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "Fotoğraf seç" }).click();
  await (await chooser).setFiles(file);
  await expect(panel.getByRole("img", { name: "Fotoğraf önizlemesi" })).toBeVisible();
  await panel.getByLabel("Yemek adı (Türkçe)").fill("Izgara köfte");
  await panel.getByRole("radio", { name: "Ana yemek" }).check();
  await panel.getByRole("button", { name: "Kütüphaneye ekle" }).click();
  await expect(panel).toBeHidden({ timeout: 20_000 });
}

test("#8: 5 MB'lık JPEG depoya ≤ 250 KB ana + ≤ 40 KB küçük görsel olarak gider", async ({ page }) => {
  test.slow(); // 12 MP fotoğraf tarayıcıda üretilip küçültülür
  const m = await mockLibrary(page);
  await page.goto("/yemekler");
  const source = await bigPhotoJpeg(page);
  expect(source.length).toBeGreaterThanOrEqual(5_000_000);
  await addWithPhoto(page, { name: "telefon.jpg", mimeType: "image/jpeg", buffer: source });

  const bySize = Object.fromEntries(m.uploads.map((u) => [u.path.split("/")[1]!, u]));
  expect(Object.keys(bySize).sort()).toEqual(["1200.webp", "400.webp", "800.webp"]);
  for (const u of m.uploads) expect(isWebp(u.body)).toBe(true);
  expect(bySize["1200.webp"]!.body.length).toBeLessThanOrEqual(250_000);
  expect(bySize["800.webp"]!.body.length).toBeLessThanOrEqual(100_000);
  expect(bySize["400.webp"]!.body.length).toBeLessThanOrEqual(40_000);
});

test("WebP üretemeyen tarayıcıda (Safari) fotoğraf JPEG olarak yüklenir; anahtar biçimi taşır", async ({
  page,
}) => {
  test.slow();
  await withoutWebpEncoder(page);
  const m = await mockLibrary(page);
  await page.goto("/yemekler");
  const source = await bigPhotoJpeg(page);
  await addWithPhoto(page, { name: "iphone.jpg", mimeType: "image/jpeg", buffer: source });

  // <hash>-jpg/{1200,800,400}.jpg, gerçek JPEG, aynı boyut hedefleri ve önbellek başlığı
  const key = m.uploads[0]!.path.split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}-jpg$/);
  expect(m.uploads.map((u) => u.path).sort()).toEqual([
    `${key}/1200.jpg`,
    `${key}/400.jpg`,
    `${key}/800.jpg`,
  ]);
  const limits: Record<string, number> = { "400.jpg": 40_000, "800.jpg": 100_000, "1200.jpg": 250_000 };
  for (const u of m.uploads) {
    expect(u.contentType).toBe("image/jpeg");
    expect(u.cacheControl).toBe("public, max-age=31536000, immutable");
    expect(isJpeg(u.body)).toBe(true);
    expect(u.body.length).toBeLessThanOrEqual(limits[u.path.split("/")[1]!]!);
  }
  expect(m.writes[0]!.body).toMatchObject({ image_path: key });
  // Kart, menü ile aynı adres kuralıyla JPEG'i ister
  await expect(card(page, "Izgara köfte").locator("img")).toHaveAttribute(
    "src",
    `${SUPABASE}/storage/v1/object/public/dishes/${key}/400.jpg`,
  );
  await expect(card(page, "Izgara köfte").locator("img")).toHaveAttribute(
    "srcset",
    new RegExp(`${key}/1200\\.jpg 1200w`),
  );
});

test("düzenleme ve pasife alma: silinmez, PATCH ile pasif olur ve ayrı bölüme geçer", async ({ page }) => {
  const m = await mockLibrary(page);
  await page.goto("/yemekler");
  await card(page, "Mercimek çorbası").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await expect(panel.getByLabel("Yemek adı (Türkçe)")).toHaveValue("Mercimek çorbası");
  await expect(panel.getByRole("radio", { name: "Çorba" })).toBeChecked();
  await expect(panel.getByRole("switch", { name: "Vegan" })).toBeChecked();
  await expect(panel.getByRole("img", { name: "Fotoğraf önizlemesi" })).toHaveAttribute(
    "src",
    new RegExp(`${KEY_SOUP}/800\\.webp$`),
  );
  expect(axeSummary(await axe(page))).toEqual([]);

  const active = panel.getByRole("switch", { name: "Aktif" });
  await expect(active).toBeChecked();
  await active.uncheck();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel).toBeHidden();

  expect(m.uploads).toEqual([]);
  expect(m.writes).toHaveLength(1);
  expect(m.writes[0]!.method).toBe("PATCH");
  expect(m.writes[0]!.url.searchParams.get("id")).toBe("eq.d1");
  expect(m.writes[0]!.body).toMatchObject({ is_active: false, image_path: KEY_SOUP, category_id: 1 });
  expect(m.methods).not.toContain("DELETE");

  await expect(page.getByRole("status").filter({ hasText: "kaydedildi" })).toHaveText(
    "Mercimek çorbası kaydedildi.",
  );
  await expect(activeSection(page)).not.toContainText("Mercimek çorbası");
  await expect(inactiveSection(page).getByRole("listitem")).toHaveText([/Kuru fasulye/, /Mercimek/]);
  // Pasif yemeğin son menü bilgisi (geçmiş menü) korunur
  await expect(card(page, "Mercimek çorbası")).toContainText("Son menü: dün");
  // #80: upcoming usage is read first; with none, the dish is deactivated directly without the dialog
  expect(m.order).toEqual(["rpc dish_future_usage", "PATCH dishes"]);
  expect(m.rpc[0]!.body).toEqual({ p_dish_id: "d1" });
  // Focus returns to the card that opened the panel, now in the inactive section
  await expect(card(page, "Mercimek çorbası").getByRole("button")).toBeFocused();
});

test("ileri tarihli menüdeki yemek pasife alınırken uyarı verilir; fotoğraf kaldırılabilir", async ({
  page,
}) => {
  const m = await mockLibrary(page);
  await page.goto("/yemekler");
  await card(page, "İzmir köfte").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await expect(panel.getByText(/tarihli menüde/)).toHaveCount(0);
  await panel.getByRole("button", { name: "Fotoğrafı kaldır" }).click();
  await expect(panel.getByRole("button", { name: "Fotoğraf seç" })).toBeVisible();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel).toBeHidden();
  expect(m.writes[0]!.body).toMatchObject({ image_path: null });
  await expect(card(page, "İzmir köfte").locator(".cma-dish--placeholder")).toBeVisible();

  await card(page, "Sütlaç").getByRole("button").click();
  await expect(
    page.getByRole("dialog", { name: "Yemeği düzenle" }).getByText("tarihli menüde. Pasife alırken"),
  ).toBeVisible();
});

test("kaydetme hatası anlaşılır mesajla gösterilir, panel açık kalır", async ({ page }) => {
  await mockLibrary(page, { failWrite: true });
  await page.goto("/yemekler");
  await card(page, "Tarhana").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Yemek kaydedilemedi. Tekrar dene.");
  await expect(panel.getByRole("button", { name: "Kaydet" })).toBeEnabled();
});

test("yükleme hatasında tekrar denenebilir", async ({ page }) => {
  await mockLibrary(page, { failLoadOnce: true });
  await page.goto("/yemekler");
  await expect(page.getByRole("alert")).toHaveText(/Yemekler yüklenemedi/);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(activeSection(page).getByRole("listitem")).toHaveCount(5);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockLibrary(page);
  await page.goto("/yemekler");
  await expect(activeSection(page).getByRole("listitem")).toHaveCount(5);
  await expect(card(page, "Mercimek çorbası").locator("img")).toBeVisible();
  await page.screenshot({ path: info.outputPath("liste.png"), fullPage: true });

  await page.getByRole("button", { name: "Yeni yemek" }).click();
  const panel = page.getByRole("dialog", { name: "Yeni yemek" });
  const chooser = page.waitForEvent("filechooser");
  await panel.getByRole("button", { name: "Fotoğraf seç" }).click();
  await (await chooser).setFiles({ name: "tavuk.png", mimeType: "image/png", buffer: png(1000, 800) });
  await panel.getByLabel("Yemek adı (Türkçe)").fill("Fırında sebzeli tavuk");
  await panel.getByRole("radio", { name: "Ana yemek" }).check();
  await panel.getByRole("button", { name: "Kırp" }).click();
  await page.screenshot({ path: info.outputPath("yeni-yemek.png") });
  await panel.getByRole("group", { name: "Alerjenler" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("yeni-yemek-alt.png") });
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

// ---------------------------------------------------------------------------
// #80 Deactivation: choice dialog for dishes on upcoming menus
// ---------------------------------------------------------------------------

const P_STD = "00000000-0000-0000-0000-00000000a001";
const P_PRE = "00000000-0000-0000-0000-00000000a002";
/** Rice pudding (d2): locked today (5 choices); tomorrow published on Standart (2 choices) and draft on Premium. */
const USAGE: Record<string, Usage[]> = {
  d2: [
    {
      day: day(0),
      package_id: P_STD,
      package_name_i18n: { tr: "Standart" },
      published: true,
      locked: true,
      selections: 5,
    },
    {
      day: day(1),
      package_id: P_STD,
      package_name_i18n: { tr: "Standart" },
      published: true,
      locked: false,
      selections: 2,
    },
    {
      day: day(1),
      package_id: P_PRE,
      package_name_i18n: { tr: "Premium" },
      published: false,
      locked: false,
      selections: 0,
    },
  ],
};
const longDay = (iso: string) =>
  new Intl.DateTimeFormat("tr", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const choiceDialog = (page: Page) => page.getByRole("dialog", { name: "Sütlaç ileri tarihli menülerde" });

/** Opens the rice pudding (d2) for editing, turns it inactive and saves; returns the edit panel once the dialog is up. */
async function deactivateSutlac(page: Page) {
  await card(page, "Sütlaç").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await panel.getByRole("switch", { name: "Aktif" }).uncheck();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(choiceDialog(page)).toBeVisible();
  return panel;
}

test("dialog lists affected days with their state and choices; remove saves fields, then deactivates and announces", async ({
  page,
}) => {
  const m = await mockLibrary(page, { usage: USAGE });
  await page.goto("/yemekler");
  const panel = await deactivateSutlac(page);
  const dialog = choiceDialog(page);
  await expect(dialog).toContainText(
    "Bu yemek bugün ve sonrasında 3 menü gününde var. Bu günlerde 7 çalışan seçimi var.",
  );
  const days = dialog.getByRole("list", { name: "Etkilenen menü günleri" }).getByRole("listitem");
  await expect(days).toHaveCount(3);
  await expect(days.nth(0)).toContainText(longDay(day(0)));
  await expect(days.nth(0)).toContainText("Standart");
  await expect(days.nth(0)).toContainText("Yayında");
  await expect(days.nth(0)).toContainText("Kilitli");
  await expect(days.nth(0)).toContainText("5 çalışan seçti");
  await expect(days.nth(1)).toContainText(longDay(day(1)));
  await expect(days.nth(1)).not.toContainText("Kilitli");
  await expect(days.nth(1)).toContainText("2 çalışan seçti");
  await expect(days.nth(2)).toContainText("Premium");
  await expect(days.nth(2)).toContainText("Taslak");
  await expect(days.nth(2)).toContainText("Seçen yok");
  await expect(dialog).toContainText("Kilitli günlerin menü kapanışı geçti; bu günler değişmez.");
  const keep = dialog.getByRole("button", { name: "Menülerde bırak" });
  const remove = dialog.getByRole("button", { name: "Gelecek menülerden çıkar" });
  // The safe option has focus; each option's consequence is its accessible description
  await expect(keep).toBeFocused();
  await expect(keep).toHaveAccessibleDescription(
    "Yemek pasif olur ama bu menülerde kalır; çalışanların seçimleri korunur.",
  );
  await expect(remove).toHaveAccessibleDescription(
    "Kilitli olmayan 2 menü gününden çıkarılır; 2 seçim silinir, o çalışanlar yeniden seçer.",
  );
  // Nothing has been written yet
  expect(m.order).toEqual(["rpc dish_future_usage"]);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await remove.click();
  await expect(dialog).toBeHidden();
  await expect(panel).toBeHidden();
  // Fields are saved first (without is_active), then a single deactivation RPC
  expect(m.order).toEqual(["rpc dish_future_usage", "PATCH dishes", "rpc deactivate_dish"]);
  expect(m.writes[0]!.url.searchParams.get("id")).toBe("eq.d2");
  expect(m.writes[0]!.body).not.toHaveProperty("is_active");
  expect(m.writes[0]!.body).toMatchObject({ category_id: 4, allergens: ["milk"] });
  expect(m.rpc.at(-1)!.body).toEqual({ p_dish_id: "d2", p_remove_from_menus: true });
  await expect(page.getByRole("status").filter({ hasText: "pasife alındı" })).toHaveText(
    "Sütlaç pasife alındı. 2 menü satırı ve 2 çalışan seçimi kaldırıldı; kilitli 1 gün değişmedi.",
  );
  await expect(inactiveSection(page)).toContainText("Sütlaç");
  await expect(card(page, "Sütlaç").getByRole("button")).toBeFocused();
});

test("keep on menus: only deactivates and still saves the other edits", async ({ page }) => {
  const m = await mockLibrary(page, { usage: USAGE });
  await page.goto("/yemekler");
  await card(page, "Sütlaç").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await panel.getByRole("switch", { name: "Vegan" }).check();
  await panel.getByRole("switch", { name: "Aktif" }).uncheck();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await choiceDialog(page).getByRole("button", { name: "Menülerde bırak" }).click();
  await expect(panel).toBeHidden();
  expect(m.order).toEqual(["rpc dish_future_usage", "PATCH dishes", "rpc deactivate_dish"]);
  expect(m.writes[0]!.body).toMatchObject({ tags: ["vegetarian", "vegan"] });
  expect(m.writes[0]!.body).not.toHaveProperty("is_active");
  expect(m.rpc.at(-1)!.body).toEqual({ p_dish_id: "d2", p_remove_from_menus: false });
  await expect(page.getByRole("status").filter({ hasText: "pasife alındı" })).toHaveText(
    "Sütlaç pasife alındı; ileri tarihli menülerde kalıyor.",
  );
  await expect(inactiveSection(page)).toContainText("Sütlaç");
});

test("dismissing the dialog saves nothing and returns focus to Save", async ({ page }) => {
  const m = await mockLibrary(page, { usage: USAGE });
  await page.goto("/yemekler");
  const panel = await deactivateSutlac(page);
  await page.keyboard.press("Escape");
  await expect(choiceDialog(page)).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Kaydet" })).toBeFocused();
  expect(m.writes).toEqual([]);
  expect(m.rpc.map((c) => c.fn)).toEqual(["dish_future_usage"]);
  await expect(panel.getByRole("switch", { name: "Aktif" })).not.toBeChecked();

  // The Close button behaves the same; saving again reopens the dialog
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await choiceDialog(page).getByRole("button", { name: "Kapat" }).click();
  await expect(panel.getByRole("button", { name: "Kaydet" })).toBeFocused();
  expect(m.writes).toEqual([]);
  expect(m.rpc.map((c) => c.fn)).toEqual(["dish_future_usage", "dish_future_usage"]);
});

test("a failed deactivation shows a clear message in the dialog and can be retried", async ({ page }) => {
  const m = await mockLibrary(page, {
    usage: USAGE,
    failDeactivateOnce: { status: 500, body: { code: "XX000", message: "boom" } },
  });
  await page.goto("/yemekler");
  await deactivateSutlac(page);
  const dialog = choiceDialog(page);
  await dialog.getByRole("button", { name: "Gelecek menülerden çıkar" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Yemek pasife alınamadı. Tekrar dene.");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Gelecek menülerden çıkar" }).click();
  await expect(dialog).toBeHidden();
  expect(m.rpc.filter((c) => c.fn === "deactivate_dish")).toHaveLength(2);
  await expect(page.getByRole("status").filter({ hasText: "pasife alındı" })).toContainText("2 menü satırı");
});

test("a server not_found hint is shown as its dictionary message", async ({ page }) => {
  await mockLibrary(page, {
    usage: USAGE,
    failDeactivateOnce: {
      status: 400,
      body: { code: "P0001", hint: "not_found", message: "Dish not found" },
    },
  });
  await page.goto("/yemekler");
  await deactivateSutlac(page);
  const dialog = choiceDialog(page);
  await dialog.getByRole("button", { name: "Menülerde bırak" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Bu yemek artık yok. Sayfayı yenile.");
});

test("if the usage lookup fails, nothing is saved and the form shows an error", async ({ page }) => {
  const m = await mockLibrary(page, { usage: USAGE });
  await page.route(`${SUPABASE}/rest/v1/rpc/dish_future_usage`, (route) =>
    route.fulfill({ status: 500, json: { message: "boom" } }),
  );
  await page.goto("/yemekler");
  await card(page, "Sütlaç").getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Yemeği düzenle" });
  await panel.getByRole("switch", { name: "Aktif" }).uncheck();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Menü kullanımı okunamadı. Tekrar dene.");
  expect(m.writes).toEqual([]);
  await expect(choiceDialog(page)).toHaveCount(0);
});

test("deactivation dialog screenshot (for visual review)", async ({ page }, info) => {
  await mockLibrary(page, { usage: USAGE });
  await page.goto("/yemekler");
  await deactivateSutlac(page);
  await page.screenshot({ path: info.outputPath("deactivation-dialog.png") });
});
