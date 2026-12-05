import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import {
  SUPABASE,
  buildWeek,
  dishId,
  dishName,
  expect,
  signedIn,
  test,
  today,
  yesterday,
} from "./fixtures.ts";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signedIn(page);
});

const card = (page: import("@playwright/test").Page, n: number) =>
  page.getByRole("button", { name: new RegExp(`^${dishName(n)}`) });

test("bugünün menüsü: dört kategori, kapanış geri sayımı, erişilebilir, yatay kaydırma yok", async ({
  page,
}) => {
  await page.goto("/aksoy/menu");
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  for (const c of ["Çorba", "Ana yemek", "Yardımcı", "Tatlı / meyve"])
    await expect(page.getByRole("heading", { level: 2, name: c })).toBeVisible();
  await expect(page.getByText(/Seçim \d{2}:\d{2}'da kapanır · (\d+ sa \d+ dk|\d+ dk) kaldı/)).toBeVisible();
  await expect(page.getByText("0 / 4 seçildi")).toBeVisible();
  await expect(page.getByRole("button", { name: "Onayla" })).toBeDisabled();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("seçim kaydedilir; sayfa yenilenince korunur", async ({ page, mock }) => {
  await page.goto("/aksoy/menu");
  await card(page, 2).click();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
  await expect.poll(() => mock.selections.get(today())?.get(2)).toBe(dishId(today(), 2));
  // Aynı kategoride başka yemek: seçim değişir, tek kalır
  await card(page, 3).click();
  await expect(card(page, 3)).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => mock.selections.get(today())?.get(2)).toBe(dishId(today(), 3));
  await page.reload();
  await expect(card(page, 3)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
});

test("dört kategori seçilince Onayla açılır; onay ekranı özeti gösterir ve geri dönülür", async ({
  page,
}) => {
  await page.goto("/aksoy/menu");
  for (const n of [0, 2, 5, 7]) await card(page, n).click();
  await expect(page.getByText("4 / 4 seçildi")).toBeVisible();
  await page.getByRole("link", { name: "Onayla" }).click();
  await expect(page.getByRole("heading", { name: "Afiyet olsun!" })).toBeVisible();
  for (const n of [0, 2, 5, 7]) await expect(page.getByText(dishName(n))).toBeVisible();
  await expect(page.getByText(/'a kadar değiştirebilirsin/)).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  await page.getByRole("link", { name: "Seçimi değiştir" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  await expect(card(page, 7)).toHaveAttribute("aria-pressed", "true");
});

test("sunucu reddederse (kapanış geçti) seçim geri alınır ve anlaşılır mesaj görünür", async ({
  page,
  mock,
}) => {
  await page.goto("/aksoy/menu");
  mock.selectError = "cutoff_passed";
  await card(page, 2).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Bu günün seçimi kapandı. Son kaydedilen seçimin geçerli.",
  );
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "false");
});

test("ağ hatası: seçim geri alınır, tekrar dene mesajı", async ({ page }) => {
  await page.goto("/aksoy/menu");
  await page.route("**/rest/v1/rpc/employee_select", (r) => r.abort());
  await card(page, 2).click();
  await expect(page.getByRole("alert")).toHaveText(/Bağlantı kurulamadı/);
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "false");
});

test("kapanmış gün salt okunur ve son seçimi gösterir", async ({ page, mock }) => {
  mock.selections.set(yesterday(), new Map([[2, dishId(yesterday(), 4)]]));
  await page.goto(`/aksoy/menu?gun=${yesterday()}`);
  await expect(page.getByText("Bu günün seçimi kapandı")).toBeVisible();
  await expect(card(page, 4)).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, 2)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Onayla" })).toBeDisabled();
});

test("gün segmenti haftanın günleri arasında gezdirir", async ({ page }) => {
  await page.goto("/aksoy/menu");
  const days = page.getByRole("group", { name: "Hafta günleri" }).getByRole("radio");
  await expect(days).toHaveCount(7);
  // Erişilebilir ad tam gün etiketi (ör. "7 Aralık Pazartesi"), görünen etiket kısa
  const other = await days.evaluateAll(
    (els, t) => els.findIndex((e) => (e as HTMLInputElement).value !== t),
    today(),
  );
  const value = await days.nth(other).getAttribute("value");
  // Seçim adrese yazılır (yönlendirme eşzamansız); click + bekleyen doğrulama
  await days.nth(other).click();
  await expect(page).toHaveURL(new RegExp(`\\?gun=${value}$`));
  await expect(days.nth(other)).toBeChecked();
});

test("detay: fotoğraf, etiket ve alerjenler; Bunu seç kaydeder ve ekrana döner", async ({ page, mock }) => {
  await page.goto("/aksoy/menu");
  await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
  const sheet = page.getByRole("dialog", { name: dishName(2) });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Ana yemek · 1/3")).toBeVisible();
  await expect(sheet.getByText("Süt içerir")).toBeVisible();
  await expect(sheet.getByText("Gluten içerir")).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  // Diğer seçeneğe geç, onu seç
  await sheet.getByRole("button", { name: dishName(3) }).click();
  await expect(page.getByRole("dialog", { name: dishName(3) })).toBeVisible();
  await page.getByRole("button", { name: "Bunu seç" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).not.toHaveURL(/yemek=/);
  await expect(card(page, 3)).toHaveAttribute("aria-pressed", "true");
  expect(mock.selections.get(today())?.get(2)).toBe(dishId(today(), 3));
});

test("detay geri tuşuyla kapanır", async ({ page }) => {
  await page.goto("/aksoy/menu");
  await page.getByRole("link", { name: `${dishName(0)} detayı` }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("dish detail: choosing closes the sheet and returns focus to the detail link (#119)", async ({
  page,
}) => {
  await page.goto("/aksoy/menu");
  const link = page.getByRole("link", { name: `${dishName(2)} detayı` });
  await link.click();
  const sheet = page.getByRole("dialog", { name: dishName(2) });
  await sheet.getByRole("button", { name: "Bunu seç" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/yemek=/);
  await expect(link).toBeFocused();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
});

test("dish detail: browser Back returns focus to the detail link (#119)", async ({ page }) => {
  await page.goto("/aksoy/menu");
  const link = page.getByRole("link", { name: `${dishName(0)} detayı` });
  await link.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(link).toBeFocused();
});

for (const [name, reject, message] of [
  ["cutoff passed", "cutoff_passed", "Bu günün seçimi kapandı. Son kaydedilen seçimin geçerli."],
  ["network failure", "network", "Bağlantı kurulamadı; seçimin kaydedilmedi. Tekrar dene."],
] as const) {
  test(`dish detail: a failed choice (${name}) is shown and announced inside the sheet (#119)`, async ({
    page,
    mock,
  }) => {
    await page.goto("/aksoy/menu");
    if (reject === "network") await page.route("**/rest/v1/rpc/employee_select", (r) => r.abort());
    else mock.selectError = reject;
    await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
    const sheet = page.getByRole("dialog", { name: dishName(2) });
    const choose = sheet.getByRole("button", { name: "Bunu seç" });
    await choose.click();
    // The message lives in an alert region inside the open sheet, next to the button that failed.
    await expect(sheet.getByRole("alert")).toHaveText(message);
    await expect(sheet.getByRole("alert")).toBeVisible();
    await expect(choose).toHaveAccessibleDescription(message);
    await expect(sheet).toBeVisible();
    await expect(choose).toBeFocused();
    await expect(choose).toBeEnabled();
    // Nothing is written behind the modal, where it would be inert and covered.
    await expect(page.locator(".menu-live[role=alert]")).toBeEmpty();
    expect(axeSummary(await axe(page))).toEqual([]);
  });
}

for (const [hint, message, focused, gone] of [
  ["not_on_menu", "Bu yemek artık menüde değil. Menü yenilendi.", "Ana yemek", "dish"],
  ["closed_day", "Bu gün servis yok.", "Bugün", "day"],
] as const) {
  test(`dish detail: a ${hint} rejection that removes the ${gone === "day" ? "day's menu" : "dish"} moves the error to the page (#119)`, async ({
    page,
    mock,
  }) => {
    await page.goto("/aksoy/menu");
    await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
    const sheet = page.getByRole("dialog", { name: dishName(2) });
    await expect(sheet).toBeVisible();
    mock.selectError = hint;
    // The week is re-read after the rejection, and the dish (or the whole day's menu) is no longer on it.
    await page.route("**/rest/v1/rpc/employee_week", (route) => {
      const week = buildWeek(mock.selections);
      for (const d of week.days)
        d.items = d.items.filter((i) =>
          gone === "day" ? d.day !== today() : i.dish.id !== dishId(d.day, 2),
        );
      return route.fulfill({ json: week });
    });
    await sheet.getByRole("button", { name: "Bunu seç" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The sheet cannot stay, so its message is announced on the page and focus lands somewhere meaningful.
    await expect(page.locator(".menu-live[role=alert]")).toHaveText(message);
    await expect(page.getByRole("heading", { name: focused, exact: true })).toBeFocused();
    await expect(page).not.toHaveURL(/yemek=/);
    expect(axeSummary(await axe(page))).toEqual([]);
  });
}

test("dish detail: while saving, the button keeps its label and looks disabled even under the pointer (#119)", async ({
  page,
}) => {
  await page.goto("/aksoy/menu");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rest/v1/rpc/employee_select", async (route) => {
    await held;
    await route.fallback();
  });
  await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
  const sheet = page.getByRole("dialog", { name: dishName(2) });
  const choose = sheet.getByRole("button", { name: "Bunu seç" });
  await choose.click();
  // The pointer is still over the button; the shared hover style must not win over the inactive one.
  await expect(choose).toHaveAttribute("aria-disabled", "true");
  const look = (el: Element) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color };
  };
  const confirm = page.locator(".menu-bar").getByRole("button", { name: "Onayla", includeHidden: true });
  const disabledLook = await confirm.evaluate(look);
  // Polled: the background transitions from the hover fill.
  await expect.poll(() => choose.evaluate(look)).toEqual(disabledLook);
  release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("dish detail: after the cutoff the choose button says why it is inactive (#119)", async ({ page }) => {
  await page.goto(`/aksoy/menu?gun=${yesterday()}&yemek=${dishId(yesterday(), 2)}`);
  const sheet = page.getByRole("dialog", { name: dishName(2) });
  const choose = sheet.getByRole("button", { name: "Bunu seç" });
  await expect(choose).toHaveAttribute("aria-disabled", "true");
  await expect(choose).toHaveAccessibleDescription("Bu günün seçimi kapandı");
  await expect(sheet.getByText("Bu günün seçimi kapandı")).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("dish detail: an inactive choose button stays focusable and does nothing (#119)", async ({
  page,
  mock,
}) => {
  mock.selections.set(today(), new Map([[2, dishId(today(), 2)]]));
  await page.goto("/aksoy/menu");
  await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
  const chosen = page.getByRole("dialog").getByRole("button", { name: "Seçimin bu" });
  await expect(chosen).toHaveAttribute("aria-disabled", "true");
  await chosen.focus();
  await page.keyboard.press("Enter");
  await expect(chosen).toBeFocused();
  expect(mock.calls.filter((c) => c.fn === "employee_select")).toEqual([]);
});

test("dish detail: opening another option moves focus to the new title (#119)", async ({ page }) => {
  await page.goto("/aksoy/menu");
  await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: dishName(3) })
    .click();
  const sheet = page.getByRole("dialog", { name: dishName(3) });
  await expect(sheet.getByRole("heading", { level: 2, name: dishName(3) })).toBeFocused();
});

test("dish detail: title, Back and the choose button stay in view while the sheet scrolls (#120)", async ({
  page,
}) => {
  await page.goto("/aksoy/menu");
  await page.getByRole("link", { name: `${dishName(0)} detayı` }).click();
  const sheet = page.getByRole("dialog", { name: dishName(0) });
  const visible = async () => {
    await expect(sheet.getByRole("heading", { level: 2, name: dishName(0) })).toBeInViewport({ ratio: 1 });
    await expect(sheet.getByRole("button", { name: "Geri" })).toBeInViewport({ ratio: 1 });
    await expect(sheet.getByRole("button", { name: "Bunu seç" })).toBeInViewport({ ratio: 1 });
  };
  await visible();
  await sheet.locator(".cma-panel__body").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await visible();
  // The photo is never downloaded wider than the sheet shows it.
  await expect(sheet.locator("img")).toHaveAttribute("sizes", "(min-width: 721px) 600px, calc(100vw - 40px)");
  const width = page.viewportSize()!.width;
  const box = (await sheet.locator(".cma-panel__surface").boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(width > 720 ? 640 : width);
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("hareket azaltma açıkken onay animasyonu kapalı", async ({ page, mock }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  mock.selections.set(
    today(),
    new Map([
      [1, dishId(today(), 0)],
      [2, dishId(today(), 2)],
      [3, dishId(today(), 5)],
      [4, dishId(today(), 7)],
    ]),
  );
  await page.goto(`/aksoy/menu/onay?gun=${today()}`);
  const check = page.locator(".menu-confirm__check");
  await expect(check).toBeVisible();
  expect(await check.evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await check.evaluate((e) => getComputedStyle(e).animationName)).toBe("menu-pop");
});

test("görseller srcset ile küçük boyutta yüklenir", async ({ page, mock }, info) => {
  test.skip(info.project.name !== "masaustu", "DPR 1'de 200 px kart → 400w beklenir");
  await page.goto("/aksoy/menu");
  const img = page.getByRole("button", { name: new RegExp(`^${dishName(0)}`) }).locator("img");
  await expect(img).toHaveAttribute("sizes", "200px");
  await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).currentSrc)).toMatch(/\/400\.webp$/);
  expect(mock.images.every((p) => p.endsWith("/400.webp"))).toBe(true);
});

test("oturum düşerse giriş ekranına dönülür", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "cma.session.aksoy",
      JSON.stringify({
        token: "gecersiz",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        firstName: "Ayşe",
        firm: { name: "Aksoy Lojistik", slug: "aksoy", logo_path: null },
      }),
    ),
  );
  await page.goto("/aksoy/menu");
  await expect(page).toHaveURL(/\/aksoy$/);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await page.goto("/aksoy/menu");
  await card(page, 2).click();
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
  await page.screenshot({ path: info.outputPath("menu.png"), fullPage: true });
  await page.getByRole("link", { name: `${dishName(2)} detayı` }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: info.outputPath("detay.png") });
  // Error state inside the sheet: another dish of the same category fails to save
  await page
    .getByRole("dialog")
    .getByRole("button", { name: dishName(3) })
    .click();
  await page.route("**/rest/v1/rpc/employee_select", (r) => r.abort());
  await page.getByRole("dialog").getByRole("button", { name: "Bunu seç" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).not.toBeEmpty();
  await page.screenshot({ path: info.outputPath("detay-hata.png") });
});

test("an invalid image key shows the plate placeholder on the card and in the detail (#211)", async ({
  page,
  mock,
}) => {
  // Nothing in the database constrains the key format yet: a bad row must not break the menu
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_week`, (route) => {
    const week = buildWeek(new Map());
    for (const day of week.days) for (const item of day.items) item.dish.image_path = "photo.jpg";
    return route.fulfill({ json: week });
  });
  await page.goto("/aksoy/menu");
  await expect(card(page, 0)).toBeVisible();
  await expect(card(page, 0).locator("img")).toHaveCount(0);
  await page.getByRole("link", { name: `${dishName(0)} detayı` }).click();
  await expect(page.getByRole("dialog", { name: dishName(0) })).toBeVisible();
  await expect(page.getByRole("dialog").locator("img")).toHaveCount(0);
  expect(mock.images).toEqual([]);
});
