// Co-branding (#23): catering logosu ana marka, abone firma küçük "<Firma> için" rozeti. Logo yoksa ad
// metin olarak; koyu zeminde okunmayan logo açık kapsülde; `features.coBranding` kapalıysa rozet yok.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { FIRM, QR, SUPABASE, expect, test } from "./fixtures.ts";

const tenant = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
) as { name: string; brand: { logo: string; logoDark?: string } };

const FIRM_ID = "00000000-0000-0000-0000-00000000f001";
const HASH = "0123456789abcdef0123456789abcdef";
/** Saydam zeminde renkli çizim: her zeminde okunur (anahtar eksiz). */
const KEY_COLOR = `${FIRM_ID}/${HASH}`;
/** Saydam zeminde koyu çizim: yüklemede `_light` (açık kapsül) hesaplanmış, PNG yedeği. */
const KEY_DARK_INK = `${FIRM_ID}/${HASH}_light-png`;

/** Bağımlılıksız RGBA PNG: ortada yazıya benzer şerit ve daire, çevresi saydam. */
function logoPng(ink: [number, number, number]) {
  const w = 240;
  const h = 80;
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const circle = (x - 40) ** 2 + (y - 40) ** 2 < 30 ** 2;
      const bar = x > 84 && x < 228 && ((y > 22 && y < 36) || (y > 46 && y < 58 && x < 180));
      if (circle || bar) raw.set([...ink, 255], y * (w * 4 + 1) + 1 + x * 4);
    }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Firma logosu ve giriş bilgisi taklidi (fixtures.ts'tekinden önce eşleşir); `logo` testte değişebilir. */
async function withFirmLogo(page: Page, logo_path: string | null) {
  const state = { logo_path, requested: [] as string[] };
  await page.route(`${SUPABASE}/storage/v1/object/public/firm-logos/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    state.requested.push(path);
    const body = path.includes("_light") ? logoPng([16, 32, 96]) : logoPng([255, 159, 10]);
    return route.fulfill({ status: 200, contentType: "image/png", body });
  });
  await page.route(`${SUPABASE}/rest/v1/rpc/firm_login_info`, (route) =>
    route.fulfill({ json: { ok: true, firm: { ...FIRM, logo_path: state.logo_path }, kvkk_url: null } }),
  );
  return state;
}

/** Seçim ekranı için oturum (girişte dönen firma bilgisiyle). */
async function signedInWith(page: Page, logo_path: string | null) {
  const session = {
    token: "oturum-token",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    firstName: "Ayşe",
    firm: { ...FIRM, logo_path },
  };
  await page.addInitScript((v) => sessionStorage.setItem("cma.session.aksoy", v), JSON.stringify(session));
}

/**
 * `tenant.json › features.coBranding: false` ile yapılmış build'in taklidi: tenant yapılandırması
 * build'de pakete gömülür; burada pakette anahtar kapalıya çevrilir. Anahtar bulunamazsa test düşer.
 */
async function coBrandingOff(page: Page) {
  const flipped = { count: 0 };
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/("?coBranding"?\s*:\s*)(!0|true)\b/g, (_m, key) => {
      flipped.count++;
      return `${key}!1`;
    });
    await route.fulfill({ response, body });
  });
  return flipped;
}

const badge = (page: Page) => page.locator(".cb-firm");
const catering = (page: Page) => page.getByRole("img", { name: tenant.name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("giriş: catering logosu ana marka (koyu zemin sürümü); logosuz firmada rozet metinle", async ({
  page,
}) => {
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(catering(page)).toBeVisible();
  await expect(catering(page)).toHaveAttribute("src", `/tenant/${tenant.brand.logoDark}`);
  expect(await catering(page).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // Koyu zemin logosu kapsülsüz
  await expect(page.locator(".cb-brand--capsule")).toHaveCount(0);

  await expect(badge(page)).toHaveText(`${FIRM.name} için`);
  await expect(badge(page).locator("img")).toHaveCount(0);
  await expect(badge(page).getByRole("img", { name: "Doğrulanmış firma" })).toBeVisible();
  // Rozet tek satır, taşmaz
  const box = (await badge(page).boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(44);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("giriş: firma logosu rozette; koyu zeminde okunan logo kapsülsüz, okunmayan açık kapsülde", async ({
  page,
}) => {
  const mock = await withFirmLogo(page, KEY_COLOR);
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  const logo = badge(page).locator("img");
  await expect(badge(page)).toContainText(`${FIRM.name} için`);
  await expect(logo).toHaveAttribute(
    "src",
    `${SUPABASE}/storage/v1/object/public/firm-logos/${KEY_COLOR}/400.webp`,
  );
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // Logo ad yanında süs: ekran okuyucu adı bir kez okur
  await expect(logo).toHaveAttribute("alt", "");
  await expect(badge(page).locator("[data-capsule]")).toHaveCount(0);
  expect(mock.requested).toEqual([`/storage/v1/object/public/firm-logos/${KEY_COLOR}/400.webp`]);

  mock.logo_path = KEY_DARK_INK;
  await page.reload();
  const capsule = badge(page).locator("[data-capsule]");
  await expect(capsule.locator("img")).toHaveAttribute("src", /\/firm-logos\/.+_light-png\/400\.png$/);
  // Açık kapsül: beyaz zemin, koyu çizimle ≥ 3:1 (logo.test.ts'teki hesap)
  expect(await capsule.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("logo yüklenemezse rozet adla kalır", async ({ page }) => {
  await page.route(`${SUPABASE}/storage/v1/object/public/firm-logos/**`, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route(`${SUPABASE}/rest/v1/rpc/firm_login_info`, (route) =>
    route.fulfill({ json: { ok: true, firm: { ...FIRM, logo_path: KEY_COLOR }, kvkk_url: null } }),
  );
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(badge(page)).toHaveText(`${FIRM.name} için`);
  await expect(badge(page).locator("img")).toHaveCount(0);
});

test("seçim ekranı başlığı: solda catering logosu, yanında firma rozeti (onay işaretsiz)", async ({
  page,
}) => {
  await withFirmLogo(page, KEY_COLOR);
  await signedInWith(page, KEY_COLOR);
  await page.goto("/aksoy/menu");
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  const header = page.locator(".menu-header");
  await expect(header.getByRole("img", { name: tenant.name, exact: true })).toBeVisible();
  await expect(header.locator(".cb-firm")).toContainText(`${FIRM.name} için`);
  await expect(header.locator(".cb-firm img")).toHaveAttribute("src", new RegExp(`${KEY_COLOR}/400\\.webp$`));
  await expect(header.getByRole("img", { name: "Doğrulanmış firma" })).toHaveCount(0);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("İngilizcede rozet “For <Firma>”", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "en"));
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(badge(page)).toHaveText(`For ${FIRM.name}`);
});

test("co-branding kapalı: rozet hiç render edilmez; catering logosu kalır", async ({ page }) => {
  const flipped = await coBrandingOff(page);
  const mock = await withFirmLogo(page, KEY_COLOR);
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(page.getByLabel("Soyad")).toBeVisible();
  expect(flipped.count).toBeGreaterThan(0);
  await expect(catering(page)).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await expect(page.getByText(FIRM.name)).toHaveCount(0);

  await signedInWith(page, KEY_COLOR);
  await page.goto("/aksoy/menu");
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await expect(
    page.locator(".menu-header").getByRole("img", { name: tenant.name, exact: true }),
  ).toBeVisible();
  // Logo istenmedi bile
  expect(mock.requested).toEqual([]);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  const mock = await withFirmLogo(page, KEY_DARK_INK);
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect
    .poll(() =>
      badge(page)
        .locator("img")
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("giris-koyu-logo-kapsul.png") });

  mock.logo_path = null;
  await page.reload();
  await expect(badge(page)).toHaveText(`${FIRM.name} için`);
  await page.screenshot({ path: info.outputPath("giris-logosuz.png") });

  await signedInWith(page, KEY_COLOR);
  await page.goto("/aksoy/menu");
  await expect
    .poll(() =>
      badge(page)
        .locator("img")
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("menu-baslik.png") });
});
