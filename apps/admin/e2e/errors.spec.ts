// #158 Error paths that must never blank the panel or misstate the session: a failed profile/firms load is a
// retryable error (not "signed out"), render errors are caught by route- and app-level error boundaries, and an
// invalid image key never throws while rendering.
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { PASSWORD, PEOPLE, SUPABASE, expect, signInAs, test } from "./fixtures.ts";

test.beforeEach(async ({ page }) => {
  // Assertions match the Turkish UI; pin the locale whatever the browser language is
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

const AUTH_ERROR = "Hesap bilgilerin alınamadı";
const PAGE_ERROR = "Bu sayfa gösterilirken bir sorun oluştu";

/**
 * Makes `table` fail with a 500 while `failing()` is true; otherwise the fixture's default mock answers.
 * Returns the number of requests the route saw.
 */
async function failWhile(page: Page, table: string, failing: () => boolean) {
  const seen = { count: 0 };
  await page.route(`${SUPABASE}/rest/v1/${table}*`, async (route) => {
    seen.count += 1;
    if (!failing()) return route.fallback();
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: "upstream error" }),
    });
  });
  return seen;
}

async function openNav(page: Page) {
  const isMobile = (page.viewportSize()?.width ?? 1280) <= 720;
  if (isMobile) await page.getByRole("button", { name: "Menü" }).click();
  return isMobile
    ? page.getByRole("dialog").getByRole("navigation", { name: "Ana menü" })
    : page.getByRole("navigation", { name: "Ana menü" }).first();
}

test.describe("auth state", () => {
  test("a failed profile load shows a retryable error, not the sign-in form, and retry recovers", async ({
    page,
  }) => {
    let failing = true;
    const profiles = await failWhile(page, "profiles", () => failing);
    await signInAs(page, "admin");
    await page.goto("/yemekler");

    await expect(page.getByRole("heading", { level: 1, name: AUTH_ERROR })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("İnternet bağlantını kontrol");
    // The session is valid: no sign-in form, and the address is kept for after the retry
    await expect(page.getByLabel("Şifre")).toHaveCount(0);
    await expect(page).toHaveURL(/\/yemekler$/);
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);

    // The error is not cached: retry sends a new request and renders the section
    failing = false;
    const before = profiles.count;
    await page.getByRole("button", { name: "Tekrar dene" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Yemek Kütüphanesi" })).toBeVisible();
    expect(profiles.count).toBeGreaterThan(before);
  });

  test("a failed firms load for a firm admin is the same retryable error", async ({ page }) => {
    let failing = true;
    await failWhile(page, "firms", () => failing);
    await signInAs(page, "yetkili");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: AUTH_ERROR })).toBeVisible();

    failing = false;
    await page.getByRole("button", { name: "Tekrar dene" }).click();
    await expect(page).toHaveURL(/\/calisanlarim$/);
    await expect(page.locator("#icerik")).toContainText("Aksoy Lojistik");
  });

  test("after a failed load, signing out and in again as the same user loads the profile again", async ({
    page,
  }) => {
    let failing = true;
    const profiles = await failWhile(page, "profiles", () => failing);
    await page.goto("/giris");
    await page.getByLabel("E-posta").fill(PEOPLE.admin.email);
    await page.getByLabel("Şifre").fill(PASSWORD);
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page.getByRole("heading", { level: 1, name: AUTH_ERROR })).toBeVisible();

    await page.getByRole("button", { name: "Çıkış yap" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Yönetim paneline giriş" })).toBeVisible();

    // Same user id, new session: the SIGNED_IN event reloads the profile
    failing = false;
    const before = profiles.count;
    await page.getByLabel("E-posta").fill(PEOPLE.admin.email);
    await page.getByLabel("Şifre").fill(PASSWORD);
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page).toHaveURL(/\/haftalik-menu$/);
    await expect(page.getByRole("heading", { level: 1, name: "Haftalık Menü" })).toBeVisible();
    expect(profiles.count).toBeGreaterThan(before);
  });

  test("the set-password link does not claim to be invalid when only the profile load failed", async ({
    page,
  }) => {
    await failWhile(page, "profiles", () => true);
    await signInAs(page, "admin");
    await page.goto("/auth/set-password");
    // The link's session is valid, so the password can still be set
    await expect(page.getByLabel("Yeni şifre", { exact: true })).toBeVisible();
    await expect(page.getByText("süresi dolmuş ya da geçersiz")).toHaveCount(0);
  });
});

/** Dishes page data whose rows are malformed (`null`), so rendering the list throws. */
async function brokenDishes(page: Page, broken: () => boolean) {
  await page.route(`${SUPABASE}/rest/v1/dishes*`, (route) =>
    broken()
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([null]) })
      : route.fallback(),
  );
}

test.describe("error boundaries", () => {
  test("a page that throws while rendering shows the error card in the shell; retry renders it again", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let broken = true;
    await brokenDishes(page, () => broken);
    await signInAs(page, "admin");
    await page.goto("/yemekler");

    // The shell (navigation, sign-out) stays; only the page is replaced by the card, titled with the section
    await expect(page.getByRole("heading", { level: 1, name: "Yemekler" })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText(PAGE_ERROR);
    await expect(await openNav(page)).toBeVisible();
    await page.keyboard.press("Escape");
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);

    broken = false;
    await page.getByRole("button", { name: "Tekrar dene" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Yemek Kütüphanesi" })).toBeVisible();
    // A caught render error is not an uncaught page error
    expect(errors).toEqual([]);
  });

  test("the page error resets when the user navigates to another section", async ({ page }) => {
    await brokenDishes(page, () => true);
    await signInAs(page, "admin");
    await page.goto("/yemekler");
    await expect(page.getByRole("alert")).toContainText(PAGE_ERROR);

    const nav = await openNav(page);
    await nav.getByRole("link", { name: "Ayarlar" }).click();
    await expect(page).toHaveURL(/\/ayarlar$/);
    await expect(page.getByRole("heading", { level: 1, name: "Ayarlar" })).toBeVisible();
    await expect(page.getByText(PAGE_ERROR)).toHaveCount(0);
  });

  test("a render error outside a page shows the app-level error screen; reload recovers", async ({
    page,
  }) => {
    let broken = true;
    // A profile whose name is not a string makes the shell itself throw while rendering
    await page.route(`${SUPABASE}/rest/v1/profiles*`, (route) =>
      broken
        ? route.fulfill({
            status: 200,
            contentType: "application/vnd.pgrst.object+json",
            body: JSON.stringify({ role: "catering_admin", full_name: { unexpected: true } }),
          })
        : route.fallback(),
    );
    await signInAs(page, "admin");
    await page.goto("/haftalik-menu");

    await expect(page.getByRole("heading", { level: 1, name: "Bir sorun oluştu" })).toBeVisible();
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);

    broken = false;
    await page.getByRole("button", { name: "Sayfayı yenile" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Haftalık Menü" })).toBeVisible();
  });
});

test("an invalid image key shows the placeholder instead of crashing the page", async ({ page }) => {
  await page.route(`${SUPABASE}/rest/v1/categories*`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([{ id: 1, key: "soup", name_i18n: { tr: "Çorba" }, sort: 1 }]),
    }),
  );
  await page.route(`${SUPABASE}/rest/v1/dishes*`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: "d1",
          category_id: 1,
          name_i18n: { tr: "Mercimek çorbası" },
          description_i18n: {},
          allergens: [],
          tags: [],
          // Nothing in the database constrains the key format yet (manual SQL, seed data)
          image_path: "photo.jpg",
          is_active: true,
        },
      ]),
    }),
  );
  await signInAs(page, "admin");
  await page.goto("/yemekler");
  await expect(page.getByRole("button", { name: "Mercimek çorbası" })).toBeVisible();
  await expect(page.getByText(PAGE_ERROR)).toHaveCount(0);
  await expect(page.locator("img[src*='photo.jpg']")).toHaveCount(0);
});

test("screenshots", async ({ page }, info) => {
  await failWhile(page, "profiles", () => true);
  await brokenDishes(page, () => true);
  await signInAs(page, "admin");
  await page.goto("/yemekler");
  await expect(page.getByRole("heading", { level: 1, name: AUTH_ERROR })).toBeVisible();
  await page.screenshot({ path: info.outputPath("auth-error.png"), fullPage: true, animations: "disabled" });

  await page.unroute(`${SUPABASE}/rest/v1/profiles*`);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByRole("alert")).toContainText(PAGE_ERROR);
  await page.screenshot({ path: info.outputPath("page-error.png"), fullPage: true, animations: "disabled" });
});
