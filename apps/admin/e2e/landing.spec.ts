import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Locator, Page, Request } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";
import { isJpeg, isWebp, withoutWebpEncoder } from "./images.ts";

// Landing content screen (#28). Supabase is mocked by each test's own routes (registered later matches first).

const D = {
  mercimek: "d0000000-0000-0000-0000-000000000001",
  levrek: "d0000000-0000-0000-0000-000000000002",
  hunkar: "d0000000-0000-0000-0000-000000000003",
};

const SETTINGS = {
  slogan_i18n: { tr: "Her gün taze, her gün ev lezzeti" },
  whatsapp_phone: "+905321234567",
  whatsapp_message_i18n: { tr: "Merhaba, bilgi almak istiyorum.", en: "Hello, I would like information." },
  address: "Merkez Mah. Örnek Sk. No 1, Kağıthane / İstanbul",
  map_url: "https://maps.app.goo.gl/ornek",
  opening_hours_i18n: {},
  show_client_logos: false,
};

const SLIDES = [
  { id: "s1", image_path: "a".repeat(32), title_i18n: { tr: "Her gün taze" }, subtitle_i18n: {}, sort: 0 },
  {
    id: "s2",
    image_path: "b".repeat(32),
    title_i18n: { tr: "Menünüzü çalışanlarınız seçsin" },
    subtitle_i18n: {},
    sort: 1,
  },
  { id: "s3", image_path: "c".repeat(32), title_i18n: {}, subtitle_i18n: {}, sort: 2 },
];

const DISHES = [
  {
    id: D.mercimek,
    name_i18n: { tr: "Mercimek çorbası", en: "Red lentil soup" },
    image_path: null,
    is_active: true,
  },
  { id: D.levrek, name_i18n: { tr: "Fırında levrek" }, image_path: "e".repeat(32), is_active: true },
  { id: D.hunkar, name_i18n: { tr: "Hünkâr beğendi" }, image_path: null, is_active: true },
];
const dishEmbed = (id: string) => {
  const d = DISHES.find((x) => x.id === id)!;
  return { name_i18n: d.name_i18n, image_path: d.image_path, is_active: d.is_active };
};

const FEATURED = [
  {
    id: "f1",
    dish_id: D.hunkar,
    image_path: null,
    title_i18n: {},
    subtitle_i18n: { tr: "Ana yemek" },
    sort: 0,
    dish: dishEmbed(D.hunkar),
  },
  {
    id: "f2",
    dish_id: null,
    image_path: "f".repeat(32),
    title_i18n: { tr: "Şef tabağı" },
    subtitle_i18n: {},
    sort: 1,
    dish: null,
  },
];

const CONTACTS = [
  {
    id: "c1",
    full_name: "Ayşe Yılmaz",
    title_i18n: { tr: "Genel Müdür", en: "General Manager" },
    phone: "+905321112233",
    email: "ayse@ornek.com",
    show_whatsapp: true,
    sort: 0,
  },
];

type Call = { method: string; path: string; url: URL; body: unknown; request: Request };
type Reply = { status: number; body?: unknown };

/**
 * Mocks the landing tables, `landing_status`, `dishes`, Storage and `publish-landing`.
 * `publish`: responses returned in order (the last one repeats).
 */
async function mockLanding(
  page: Page,
  opts: { publish?: Reply[]; status?: Record<string, unknown>; empty?: boolean } = {},
) {
  const calls: Call[] = [];
  let changed = false;
  let published: string | null = "2026-12-04T09:30:00Z";
  const record = (request: Request) => {
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = null; // non-JSON body (Storage: raw image bytes)
    }
    const url = new URL(request.url());
    const call = { method: request.method(), path: url.pathname, url, body, request };
    calls.push(call);
    return call;
  };
  const single = (r: Request) => (r.headers()["accept"] ?? "").includes("vnd.pgrst.object");
  const write = (m: string) => m === "POST" || m === "PATCH" || m === "DELETE";
  let n = 0;

  const table = async (
    name: string,
    rows: Record<string, unknown>[],
    make: (body: Record<string, unknown>) => Record<string, unknown>,
  ) => {
    await page.route(`${SUPABASE}/rest/v1/${name}*`, async (route) => {
      const req = route.request();
      const call = record(req);
      if (write(call.method)) changed = true;
      if (call.method === "GET") return route.fulfill({ json: single(req) ? rows[0] : rows });
      if (call.method === "POST") {
        const row = make({ id: `${name}-yeni-${++n}`, ...(call.body as Record<string, unknown>) });
        return route.fulfill({ status: 201, json: single(req) ? row : [row] });
      }
      if (call.method === "PATCH") {
        if (!single(req)) return route.fulfill({ status: 204, body: "" });
        return route.fulfill({ json: { ...rows[0], ...(call.body as object) } });
      }
      return route.fulfill({ status: 204, body: "" });
    });
  };

  await table(
    "landing_settings",
    [opts.empty ? { ...SETTINGS, whatsapp_phone: null, slogan_i18n: {} } : SETTINGS],
    (b) => b,
  );
  await table("landing_slides", opts.empty ? [] : SLIDES, (b) => ({
    title_i18n: {},
    subtitle_i18n: {},
    ...b,
  }));
  await table("landing_featured", opts.empty ? [] : FEATURED, (b) => ({
    title_i18n: {},
    subtitle_i18n: {},
    image_path: null,
    dish_id: null,
    ...b,
    dish: b.dish_id ? dishEmbed(b.dish_id as string) : null,
  }));
  await table("landing_contacts", opts.empty ? [] : CONTACTS, (b) => b);
  await page.route(`${SUPABASE}/rest/v1/dishes*`, async (route) => {
    record(route.request());
    return route.fulfill({
      json: DISHES.map(({ id, name_i18n, image_path }) => ({ id, name_i18n, image_path })),
    });
  });
  await page.route(`${SUPABASE}/rest/v1/rpc/landing_status`, async (route) => {
    record(route.request());
    return route.fulfill({
      json: opts.status ?? {
        last_published_at: published,
        content_changed_at: changed ? "2026-12-05T10:00:00Z" : "2026-12-04T09:00:00Z",
        has_unpublished_changes: changed,
      },
    });
  });
  await page.route(`${SUPABASE}/storage/v1/object/landing/**`, async (route) => {
    const call = record(route.request());
    const path = call.url.pathname.replace("/storage/v1/object/landing/", "");
    return route.fulfill({ json: { Key: `landing/${path}`, Id: path } });
  });
  const replies = opts.publish ?? [{ status: 202, body: { ok: true, published_at: "2026-12-05T10:05:00Z" } }];
  let p = 0;
  await page.route(`${SUPABASE}/functions/v1/publish-landing`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, body: "" });
    record(req);
    const reply = replies[Math.min(p++, replies.length - 1)]!;
    if (reply.status === 202) {
      changed = false;
      published = "2026-12-05T10:05:00Z";
    }
    return route.fulfill({ status: reply.status, json: reply.body ?? {} });
  });
  return calls;
}

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1280) <= 720;
const section = (page: Page, name: string | RegExp) => page.getByRole("region", { name });

/** Exactly these elements, in order, with these accessible names. */
async function expectNames(items: Locator, names: string[]) {
  await expect(items).toHaveCount(names.length);
  for (const [i, name] of names.entries()) await expect(items.nth(i)).toHaveAccessibleName(name);
}
const writes = (calls: Call[], path: string) =>
  calls.filter((c) => c.path === `/rest/v1/${path}` && c.method !== "GET");
const storagePath = (c: Call) => c.url.pathname.replace("/storage/v1/object/landing/", "");

/** Wide test image (1600×1000 PNG); cropped to 16:9 or 4:3. */
async function photoPng(page: Page) {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 1000;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 1600, 1000);
    g.addColorStop(0, "#3a2412");
    g.addColorStop(1, "#e39b2e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1600, 1000);
    ctx.fillStyle = "#eee9e0";
    ctx.beginPath();
    ctx.arc(800, 500, 300, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL("image/png").split(",")[1]!;
  });
  return { name: "slayt.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

test("loads sections and fields, shows publish status; accessible, no horizontal scroll", async ({
  page,
}) => {
  await mockLanding(page);
  await page.goto("/landing");
  await expect(page.getByRole("heading", { level: 1, name: "Landing sayfası" })).toBeVisible();
  await expect(page.getByText("Tüm değişiklikler yayında · son yayın")).toBeVisible();

  const slider = section(page, "Slider");
  await expectNames(slider.getByRole("list", { name: "Slider görselleri" }).getByRole("button"), [
    "1. görsel: Her gün taze",
    "2. görsel: Menünüzü çalışanlarınız seçsin",
    "3. görsel",
  ]);
  await expect(slider.getByLabel("Başlık (Türkçe)", { exact: true })).toHaveValue("Her gün taze");

  const featured = section(page, "Öne çıkan yemekler");
  await expectNames(featured.getByRole("list", { name: "Öne çıkan yemekler" }).getByRole("button"), [
    "1. Hünkâr beğendi Kütüphaneden",
    "2. Şef tabağı Özel görsel",
  ]);

  const contacts = section(page, "Kartvizit · yetkililer");
  await expect(contacts.getByRole("listitem")).toContainText(["Ayşe YılmazGenel Müdür · +90 532 111 22 33"]);

  const general = section(page, "İletişim ve genel");
  await expect(general.getByLabel("WhatsApp numarası")).toHaveValue("+90 532 123 45 67");
  await expect(general.getByLabel("Harita bağlantısı")).toHaveValue("https://maps.app.goo.gl/ornek");
  await expect(general.getByRole("switch", { name: "Hizmet verdiğimiz firmaları göster" })).not.toBeChecked();

  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("general settings: patches only changed columns, converts phone to E.164, previews wa.me link, shows unpublished notice", async ({
  page,
}) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const general = section(page, "İletişim ve genel");

  // Invalid values: no request is sent and the first invalid field gets focus
  await general.getByLabel("WhatsApp numarası").fill("0532 123");
  await general.getByLabel("Harita bağlantısı").fill("http://harita.example.com");
  await general.getByRole("button", { name: "Kaydet" }).click();
  await expect(general.getByLabel("WhatsApp numarası")).toHaveAttribute("aria-invalid", "true");
  await expect(general.getByLabel("WhatsApp numarası")).toBeFocused();
  await expect(general.getByText("Telefon numarası geçersiz.", { exact: false })).toBeVisible();
  await expect(general.getByText("Bağlantı https:// ile başlamalı.")).toBeVisible();
  expect(writes(calls, "landing_settings")).toEqual([]);

  await general.getByLabel("WhatsApp numarası").fill("0 (532) 765 43 21");
  await general.getByLabel("Harita bağlantısı").fill("https://maps.app.goo.gl/yeni");
  await general.getByLabel("Çalışma saatleri (Türkçe)").fill("Hafta içi 08.00–18.00");
  await general.getByRole("switch", { name: "Hizmet verdiğimiz firmaları göster" }).check();
  // Preview of the site's link: wa.me/<number without plus>?text=<encoded message>
  await expect(general.getByRole("link", { name: /wa\.me/ })).toHaveAttribute(
    "href",
    "https://wa.me/905327654321?text=Merhaba%2C%20bilgi%20almak%20istiyorum.",
  );
  await general.getByRole("button", { name: "Kaydet" }).click();
  await expect(general.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();

  const patch = writes(calls, "landing_settings")[0]!;
  expect(patch.method).toBe("PATCH");
  expect(patch.url.searchParams.get("id")).toBe("eq.true");
  expect(patch.body).toEqual({
    whatsapp_phone: "+905327654321",
    map_url: "https://maps.app.goo.gl/yeni",
    opening_hours_i18n: { tr: "Hafta içi 08.00–18.00" },
    show_client_logos: true,
  });
  // A trigger records "unpublished changes"; the screen re-reads the status
  await expect(page.getByText("Yayınlanmamış değişiklikler var", { exact: false })).toBeVisible();

  // Writing the same number differently is not a change
  await general.getByLabel("WhatsApp numarası").fill("+90 532 765 43 21");
  await general.getByRole("button", { name: "Kaydet" }).click();
  await expect(general.getByRole("status").filter({ hasText: "Değişiklik yok." })).toBeVisible();
  expect(writes(calls, "landing_settings")).toHaveLength(1);
});

test("content locale: English text is edited separately and Turkish is kept", async ({ page }) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  await page.getByRole("group", { name: "İçerik dili" }).getByRole("radio", { name: "English" }).check();
  const general = section(page, "İletişim ve genel");
  const slogan = general.getByLabel("Slogan (İngilizce)");
  await expect(slogan).toHaveAttribute("lang", "en");
  await expect(slogan).toHaveValue("");
  await slogan.fill("Fresh every day");
  await general.getByRole("button", { name: "Kaydet" }).click();
  await expect(general.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();
  expect(writes(calls, "landing_settings")[0]!.body).toEqual({
    slogan_i18n: { tr: "Her gün taze, her gün ev lezzeti", en: "Fresh every day" },
  });

  // The slide title is edited in the selected locale too
  const slider = section(page, "Slider");
  await slider.getByLabel("Başlık (İngilizce)", { exact: true }).fill("Fresh every day");
  await slider.getByRole("button", { name: "Kaydet" }).click();
  await expect(slider.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();
  const patch = writes(calls, "landing_slides")[0]!;
  expect(patch.url.searchParams.get("id")).toBe("eq.s1");
  expect(patch.body).toEqual({
    title_i18n: { tr: "Her gün taze", en: "Fresh every day" },
    subtitle_i18n: {},
  });
});

test("publish: sends a bodiless request to publish-landing only; no token or hook reaches the client", async ({
  page,
}) => {
  const calls = await mockLanding(page, { status: undefined });
  const hosts = new Set<string>();
  page.on("request", (r) => hosts.add(new URL(r.url()).origin));
  await page.goto("/landing");
  await section(page, "İletişim ve genel").getByLabel("Adres").fill("Yeni adres");
  await section(page, "İletişim ve genel").getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Yayınlanmamış değişiklikler var", { exact: false })).toBeVisible();

  const responses: string[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("/functions/v1/")) responses.push(await r.text());
  });
  await page.getByRole("button", { name: "Yayınla" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Yayın başladı." })).toHaveText(
    "Yayın başladı. Site 1–2 dakika içinde yeni içerikle açılır.",
  );
  await expect(page.getByText("Tüm değişiklikler yayında", { exact: false })).toBeVisible();

  const publish = calls.filter((c) => c.path === "/functions/v1/publish-landing");
  expect(publish).toHaveLength(1);
  const req = publish[0]!.request;
  expect(req.method()).toBe("POST");
  expect(req.postData()).toBeNull(); // no body: the client sends nothing about the build
  expect(req.headers()["authorization"]).toMatch(/^Bearer [\w-]+\.[\w-]+\./); // the session JWT only
  // The browser talks only to its own origin and the tenant's Supabase (no GitHub / Cloudflare)
  expect([...hosts].sort()).toEqual([new URL(page.url()).origin, SUPABASE].sort());
  // Neither the response the client sees nor the page contains a token, hook URL or GitHub trace
  const seen = [...responses, await page.content()].join("\n");
  expect(seen).not.toMatch(/github|api\.cloudflare|deploy hook|ghp_|github_pat_|PUBLISH_GITHUB/i);
});

test("publish: explains the 60 s limit and build failures; the button cannot be pressed twice", async ({
  page,
}) => {
  const calls = await mockLanding(page, {
    publish: [
      { status: 429, body: { error: "too_soon", retry_after: 42 } },
      { status: 502, body: { error: "deploy_hook_failed" } },
      { status: 500, body: { error: "not_configured" } },
    ],
  });
  await page.goto("/landing");
  const publish = page.getByRole("button", { name: "Yayınla" });
  await publish.click();
  await expect(page.getByRole("alert").filter({ hasText: "Az önce yayınlandı" })).toHaveText(
    "Az önce yayınlandı. 42 saniye sonra tekrar dene.",
  );
  await publish.click();
  await expect(page.getByRole("alert").filter({ hasText: "Yayın başlatılamadı" })).toBeVisible();
  await publish.click();
  await expect(page.getByRole("alert").filter({ hasText: "henüz ayarlanmamış" })).toBeVisible();
  expect(calls.filter((c) => c.path === "/functions/v1/publish-landing")).toHaveLength(3);
  // A failed publish leaves the status unchanged
  await expect(page.getByText("Tüm değişiklikler yayında", { exact: false })).toBeVisible();
});

test("slider: converts the image to 16:9 WebP in the browser, uploads it, appends it and reorders by keyboard", async ({
  page,
}) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const slider = section(page, "Slider");
  await slider.getByLabel("Görsel ekle").setInputFiles(await photoPng(page));
  await expect(slider.getByRole("status").filter({ hasText: "Görsel eklendi." })).toBeVisible();

  const uploads = calls.filter((c) => c.path.startsWith("/storage/v1/object/landing/"));
  const key = storagePath(uploads[0]!).split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  expect(uploads.map(storagePath).sort()).toEqual([`${key}/1200.webp`, `${key}/400.webp`, `${key}/800.webp`]);
  for (const u of uploads) {
    expect(u.request.headers()["content-type"]).toBe("image/webp");
    expect(u.request.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(isWebp(u.request.postDataBuffer()!)).toBe(true);
  }
  // 16:9: 1200 × 675
  const big = uploads.find((u) => storagePath(u).endsWith("1200.webp"))!;
  const size = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
    return [bmp.width, bmp.height];
  }, big.request.postDataBuffer()!.toString("base64"));
  expect(size).toEqual([1200, 675]);

  const insert = writes(calls, "landing_slides")[0]!;
  expect(insert.method).toBe("POST");
  expect(insert.body).toEqual({ image_path: key, sort: 3 });
  const thumbs = slider.getByRole("list", { name: "Slider görselleri" }).getByRole("button");
  await expect(thumbs).toHaveCount(4);
  await expect(thumbs.nth(3)).toHaveAttribute("aria-pressed", "true");

  // Keyboard: move the 4th image earlier twice; only moved rows are written and focus stays on the button
  const earlier = slider.getByRole("button", { name: "Bir öne al" });
  await earlier.focus();
  await page.keyboard.press("Enter");
  await expect(slider.getByRole("status").filter({ hasText: "3. sıraya taşındı" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(slider.getByRole("status").filter({ hasText: "2. sıraya taşındı" })).toBeVisible();
  await expect(earlier).toBeFocused();
  const sorts = writes(calls, "landing_slides")
    .filter((c) => c.method === "PATCH")
    .map((c) => [c.url.searchParams.get("id"), (c.body as { sort: number }).sort]);
  expect(sorts).toEqual([
    ["eq.landing_slides-yeni-1", 2],
    ["eq.s3", 3],
    ["eq.landing_slides-yeni-1", 1],
    ["eq.s2", 2],
  ]);
  await expect(thumbs.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(thumbs.nth(1)).toContainText("2. görsel");
});

test("slider: uploads JPEG and saves a -jpg key when the browser cannot encode WebP (Safari)", async ({
  page,
}) => {
  await withoutWebpEncoder(page);
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const slider = section(page, "Slider");
  await slider.getByLabel("Görsel ekle").setInputFiles(await photoPng(page));
  await expect(slider.getByRole("status").filter({ hasText: "Görsel eklendi." })).toBeVisible();
  await expect(slider.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  const uploads = calls.filter((c) => c.path.startsWith("/storage/v1/object/landing/"));
  const key = storagePath(uploads[0]!).split("/")[0]!;
  expect(key).toMatch(/^[0-9a-f]{32}-jpg$/);
  expect(uploads.map(storagePath).sort()).toEqual([`${key}/1200.jpg`, `${key}/400.jpg`, `${key}/800.jpg`]);
  for (const u of uploads) {
    expect(u.request.headers()["content-type"]).toBe("image/jpeg");
    expect(isJpeg(u.request.postDataBuffer()!)).toBe(true);
  }
  expect(writes(calls, "landing_slides")[0]!.body).toEqual({ image_path: key, sort: 3 });
});

test("slider: deletion needs confirmation; a non-image file is rejected", async ({ page }) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const slider = section(page, "Slider");
  await slider.getByLabel("Görsel ekle").setInputFiles({
    name: "menu.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });
  await expect(slider.getByRole("alert").filter({ hasText: "Bu dosya açılamadı" })).toBeVisible();
  expect(calls.filter((c) => c.path.startsWith("/storage/"))).toEqual([]);

  await slider.getByRole("button", { name: "2. görsel" }).click();
  await slider.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(slider.getByRole("button", { name: "Vazgeç" })).toBeFocused();
  await slider.getByRole("button", { name: "Evet, sil" }).click();
  await expect(slider.getByRole("status").filter({ hasText: "silindi." })).toBeVisible();
  const del = writes(calls, "landing_slides")[0]!;
  expect(del.method).toBe("DELETE");
  expect(del.url.searchParams.get("id")).toBe("eq.s2");
  await expect(slider.getByRole("list", { name: "Slider görselleri" }).getByRole("button")).toHaveCount(2);
});

test("featured: picks from the library (already featured dishes are disabled); custom image is 4:3 and needs a title", async ({
  page,
}) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const featured = section(page, "Öne çıkan yemekler");

  await featured.getByRole("button", { name: "Kütüphaneden seç" }).click();
  const picker = page.getByRole("dialog", { name: "Kütüphaneden yemek seç" });
  await expect(picker.getByRole("button", { name: "Eklendi Hünkâr beğendi" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await picker.getByRole("searchbox", { name: "Yemek ara" }).fill("merc");
  await expect(picker.getByRole("status")).toHaveText("1 yemek");
  expect(axeSummary(await axe(page))).toEqual([]);
  await picker.getByRole("button", { name: "Ekle Mercimek çorbası" }).click();
  await expect(picker).toBeHidden();
  await expect(
    featured.getByRole("status").filter({ hasText: "Mercimek çorbası öne çıkanlara eklendi." }),
  ).toBeVisible();
  expect(writes(calls, "landing_featured")[0]!.body).toEqual({ dish_id: D.mercimek, sort: 2 });

  // Custom image: uploaded as 4:3, focus moves to the title field; saving without a title is rejected
  await featured.getByLabel("Özel görsel yükle").setInputFiles(await photoPng(page));
  await expect(featured.getByRole("status").filter({ hasText: "Başlığını yaz ve kaydet." })).toBeVisible();
  const uploads = calls.filter((c) => c.path.startsWith("/storage/v1/object/landing/"));
  const key = storagePath(uploads[0]!).split("/")[0]!;
  const big = uploads.find((u) => storagePath(u).endsWith("1200.webp"))!;
  const size = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
    return [bmp.width, bmp.height];
  }, big.request.postDataBuffer()!.toString("base64"));
  expect(size).toEqual([1200, 900]);
  expect(writes(calls, "landing_featured")[1]!.body).toEqual({ image_path: key, sort: 3 });
  const title = featured.getByLabel("Başlık (Türkçe)", { exact: true });
  await expect(title).toBeFocused();
  await expect(featured.getByText("Başlık eksik")).toBeVisible();
  await featured.getByRole("button", { name: "Kaydet" }).click();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await title.fill("Şefin özel tabağı");
  await featured.getByRole("button", { name: "Kaydet" }).click();
  await expect(featured.getByRole("status").filter({ hasText: "Kaydedildi." })).toBeVisible();
  const patch = writes(calls, "landing_featured").find((c) => c.method === "PATCH")!;
  expect(patch.body).toEqual({ title_i18n: { tr: "Şefin özel tabağı" }, subtitle_i18n: {} });
  await expect(featured.getByText("Başlık eksik")).toHaveCount(0);
});

test("business card: adds with an E.164 phone, rejects WhatsApp without a phone, edits and deletes", async ({
  page,
}) => {
  const calls = await mockLanding(page);
  await page.goto("/landing");
  const contacts = section(page, "Kartvizit · yetkililer");
  await contacts.getByRole("button", { name: "Ekle", exact: true }).click();
  // After saving, the panel title becomes the person's name: find the panel by role, not by name
  await expect(page.getByRole("dialog", { name: "Yetkili ekle" })).toBeVisible();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByLabel("Ad soyad")).toHaveAttribute("aria-invalid", "true");
  await expect(panel.getByLabel("Ad soyad")).toBeFocused();

  await panel.getByLabel("Ad soyad").fill("Mehmet Demir");
  await panel.getByLabel("Unvan (Türkçe)").fill("Satış");
  await panel.getByRole("switch", { name: "WhatsApp'tan yaz düğmesi" }).check();
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(
    panel.getByRole("alert").filter({ hasText: "WhatsApp düğmesi için telefon numarası gerekli." }),
  ).toBeVisible();
  await expect(panel.getByLabel("Telefon")).toBeFocused();
  await panel.getByLabel("Telefon").fill("0 (532) 444 55 66");
  await panel.getByLabel("E-posta").fill("mehmet@ornek");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByText("E-posta adresi geçersiz.")).toBeVisible();
  expect(writes(calls, "landing_contacts")).toEqual([]);
  await panel.getByLabel("E-posta").fill("mehmet@ornek.com");
  await panel.getByRole("button", { name: "Kaydet" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "Mehmet Demir kaydedildi." })).toBeVisible();
  expect(writes(calls, "landing_contacts")[0]!.body).toEqual({
    full_name: "Mehmet Demir",
    title_i18n: { tr: "Satış" },
    phone: "+905324445566",
    email: "mehmet@ornek.com",
    show_whatsapp: true,
    sort: 1,
  });
  await expect(panel.getByLabel("Telefon")).toHaveValue("+90 532 444 55 66");
  await page.keyboard.press("Escape");
  await expect(contacts.getByRole("listitem")).toHaveCount(2);

  // Edit: the title is the person's name; deletion needs confirmation
  await contacts.getByRole("button", { name: "Düzenle Ayşe Yılmaz" }).click();
  const edit = page.getByRole("dialog", { name: "Ayşe Yılmaz" });
  await expect(edit.getByLabel("Telefon")).toHaveValue("+90 532 111 22 33");
  await edit.getByRole("button", { name: "Bir sonraya al" }).click();
  await expect(edit.getByRole("status").filter({ hasText: "2. sıraya taşındı" })).toBeVisible();
  await edit.getByRole("button", { name: "Sil", exact: true }).click();
  await edit.getByRole("button", { name: "Evet, sil" }).click();
  await expect(edit).toBeHidden();
  await expect(contacts.getByRole("status").filter({ hasText: "Ayşe Yılmaz silindi." })).toBeVisible();
  const del = writes(calls, "landing_contacts").find((c) => c.method === "DELETE")!;
  expect(del.url.searchParams.get("id")).toBe("eq.c1");
});

test("empty content: shows guiding texts and the never-published status", async ({ page }) => {
  await mockLanding(page, {
    empty: true,
    status: { last_published_at: null, content_changed_at: null, has_unpublished_changes: false },
  });
  await page.goto("/landing");
  await expect(page.getByText("Henüz yayınlanmadı")).toBeVisible();
  await expect(page.getByText("Henüz görsel yok. İlk görseli ekle.")).toBeVisible();
  await expect(page.getByText("Henüz öne çıkan yemek yok.")).toBeVisible();
  await expect(page.getByText("Henüz yetkili yok.")).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("a firm manager gets 403 at /landing and no landing data is requested", async ({ page, mock }) => {
  await signInAs(page, "yetkili");
  await page.goto("/landing");
  await expect(page.getByRole("heading", { name: "Bu sayfaya erişimin yok" })).toBeVisible();
  expect([...new Set(mock.rest)].sort()).toEqual(["firms", "profiles"]);
});

test("screen reader: heading, status, locale picker and sections; announcements use live regions", async ({
  page,
}) => {
  await mockLanding(page);
  await page.goto("/landing");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("main").locator(".admin-page-header")).toMatchAriaSnapshot(`
    - paragraph: "Tüm değişiklikler yayında · son yayın 4 Ara 2026 12:30"
    - heading "Landing sayfası" [level=1]
    - group "İçerik dili":
      - radio "Türkçe" [checked]
      - radio "English"
    - link "Siteyi aç (yeni sekmede açılır)"
    - button "Yayınla"
  `);
  await expectNames(page.getByRole("main").getByRole("region"), [
    "Slider",
    "Öne çıkan yemekler",
    "Kartvizit · yetkililer",
    "İletişim ve genel",
  ]);
});

test("screenshots (for visual review)", async ({ page }, info) => {
  await mockLanding(page);
  await page.goto("/landing");
  await expect(section(page, "Slider")).toBeVisible();
  await page.screenshot({ path: info.outputPath("landing.png"), fullPage: true });
  await section(page, "Kartvizit · yetkililer").getByRole("button", { name: "Düzenle Ayşe Yılmaz" }).click();
  await page.screenshot({ path: info.outputPath("landing-kartvizit.png"), fullPage: !isMobile(page) });
});
