// Blocked Web Storage (#166): "Block all cookies" in Safari or Chrome and some managed devices make reading
// `localStorage` / `sessionStorage` throw. The menu must still mount, sign in and save a selection for the page's
// lifetime; "remember me" cannot persist and says why.
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { FIRM, QR, SUPABASE, dishId, dishName, expect, test, today } from "./fixtures.ts";

// The locale cannot come from storage here: the browser language selects Turkish
test.use({ locale: "tr-TR" });

const FIRM_CODE = "7Q4X9M";
const REMEMBER = "Bu cihazda beni hatırla";
const REMEMBER_BLOCKED =
  "Tarayıcın bu sitenin veri saklamasını engelliyor: sayfa kapanınca ya da yenilenince yeniden giriş yapman gerekecek. Bunu önlemek için tarayıcı ayarlarından bu siteye çerez ve site verisi izni ver.";

/** Every read of either storage throws, as in Safari with "Block All Cookies". Returns the page's uncaught errors. */
async function blockStorage(page: Page): Promise<string[]> {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      });
    }
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function signIn(page: Page) {
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}/menu$`));
}

const card = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${dishName(n)}`) });

test("with storage blocked the app mounts, signs in and saves a selection", async ({ page, mock }) => {
  const errors = await blockStorage(page);
  await page.goto(`/${FIRM.slug}?q=${QR}`);

  await expect(page.getByText(FIRM.name)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/${FIRM.slug}$`));
  // "Remember me" cannot persist: disabled, and a note says why and how to fix it. The disabled switch leaves the
  // tab order, so the note also describes the submit button: keyboard and screen reader users hear it there
  const remember = page.getByRole("switch", { name: REMEMBER });
  await expect(remember).toBeDisabled();
  await expect(remember).not.toBeChecked();
  await expect(page.getByText(REMEMBER_BLOCKED)).toBeVisible();
  await expect(page.getByRole("button", { name: "Devam et" })).toHaveAccessibleDescription(REMEMBER_BLOCKED);
  // One level of dimming: the disabled label stays readable (at least 4.5:1 on the card)
  const label = page.locator(".cma-switch__label", { hasText: REMEMBER });
  expect(await label.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await signIn(page);
  // The server issues the short session: nothing on the device could keep a long one
  expect(mock.calls.find((c) => c.fn === "employee_login")?.args.p_remember).toBe(false);
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();

  await card(page, 2).click();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
  await expect.poll(() => mock.selections.get(today())?.get(2)).toBe(dishId(today(), 2));
  expect(errors).toEqual([]);
});

test("with storage blocked a reload asks for the firm code again and explains why", async ({
  page,
  mock,
}) => {
  const errors = await blockStorage(page);
  await page.route(`${SUPABASE}/rest/v1/rpc/firm_code_login`, (route) =>
    route.fulfill({ json: { ok: true, slug: FIRM.slug, qr_token: QR } }),
  );
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await signIn(page);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Firmanı doğrula" })).toBeVisible();
  await expect(
    page.getByText(
      "Tarayıcın bu sitenin veri saklamasını engellediği için sayfa her kapanıp açıldığında ya da yenilendiğinde firmanı yeniden doğrulaman gerekiyor. QR afişini okut ya da altındaki 6 haneli kodu yaz. Bunu önlemek için tarayıcı ayarlarından bu siteye çerez ve site verisi izni ver.",
    ),
  ).toBeVisible();
  // The first-launch text would promise that one code entry is enough; it is not shown
  await expect(page.getByText("Menüyü bu cihazda ilk kez açıyorsun.")).toBeHidden();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await page.getByRole("textbox", { name: "Firma kodu" }).fill(FIRM_CODE);
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByText(FIRM.name)).toBeVisible();
  await signIn(page);
  expect(mock.calls.filter((c) => c.fn === "employee_login")).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("screenshots with storage blocked (for visual review)", async ({ page }, info) => {
  await blockStorage(page);
  await page.goto(`/${FIRM.slug}?q=${QR}`);
  await expect(page.getByRole("switch", { name: REMEMBER })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("login-storage-blocked.png"), fullPage: true });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Firmanı doğrula" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("verify-storage-blocked.png"), fullPage: true });
});
