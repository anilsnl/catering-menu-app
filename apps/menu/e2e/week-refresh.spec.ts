// The open menu keeps its week current (#167): a tab or the installed app can stay open for days, so the week is
// refetched when the tenant's day changes, when the page comes back (visible, restored, online, focus on old data)
// and when a selection's outcome is unknown. The browser clock is faked; the week mock answers for the requested day.
import type { Page, Route } from "@playwright/test";
import { CATEGORIES, SUPABASE, expect, signedIn, test } from "./fixtures.ts";

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
const dishName = (categoryId: number) => `Yemek ${categoryId}`;

/** A server for `employee_week` / `employee_select` that keeps selections and records each requested day. */
async function weekServer(page: Page) {
  const server = {
    /** `p_week_start` of every `employee_week` call (the app sends the tenant's today). */
    weekCalls: [] as string[],
    selections: new Map<string, { category_id: number; dish_id: string }[]>(),
    /** When set, `employee_week` answers only after this resolves. */
    hold: null as Promise<void> | null,
  };
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_week`, async (route) => {
    const day = String((route.request().postDataJSON() as { p_week_start: string }).p_week_start);
    server.weekCalls.push(day);
    if (server.hold) await server.hold;
    const start = monday(day);
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => ({
      day: d,
      is_open: true,
      // 23:00 in Istanbul: the day stays open all afternoon
      deadline: `${d}T20:00:00Z`,
      items: CATEGORIES.map((c) => ({
        category_id: c.id,
        dish: {
          id: `${d}-${c.id}`,
          name_i18n: { tr: dishName(c.id) },
          description_i18n: { tr: "" },
          image_path: null,
          tags: [],
          allergens: [],
        },
      })),
      selections: server.selections.get(d) ?? [],
    }));
    // The app may have given up on a held request (timeout): its late answer goes nowhere
    await route
      .fulfill({ json: { ok: true, week_start: start, categories: CATEGORIES, days } })
      .catch(() => undefined);
  });
  return server;
}

const gate = () => {
  let open = () => undefined as void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
};

const card = (page: Page, categoryId: number) =>
  page.getByRole("button", { name: new RegExp(`^${dishName(categoryId)}`) });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signedIn(page);
});

test.describe("day changes", () => {
  // Far from the tenant (Istanbul): the tenant's calendar decides, never the device's
  test.use({ timezoneId: "America/Los_Angeles" });

  test("refetches the week when the tenant's day changes at midnight, and not before", async ({ page }) => {
    // Tuesday 2026-11-24, 23:58 in Istanbul
    await page.clock.install({ time: new Date("2026-11-24T20:58:00Z") });
    const server = await weekServer(page);
    await page.goto("/aksoy/menu");
    await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
    expect(server.weekCalls).toEqual(["2026-11-24"]);

    await page.clock.runFor(60_000);
    await page.waitForTimeout(200);
    expect(server.weekCalls).toEqual(["2026-11-24"]);

    // Jump past midnight: the 30-second check fires once (runFor would also fire the request's 15-second
    // timeout on the fake clock before the real answer arrives)
    await page.clock.fastForward(2 * 60_000);
    await expect.poll(() => server.weekCalls).toEqual(["2026-11-24", "2026-11-25"]);
    await expect(page.getByRole("radio", { name: "25 Kasım" })).toBeChecked();
  });

  test("refetches the next week when Sunday turns into Monday", async ({ page }) => {
    // Sunday 2026-11-29, 23:59 in Istanbul
    await page.clock.install({ time: new Date("2026-11-29T20:59:00Z") });
    const server = await weekServer(page);
    await page.goto("/aksoy/menu");
    await expect(page.getByRole("radio", { name: "29 Kasım" })).toBeChecked();

    // Jump past midnight: the 30-second check fires once (runFor would also fire the request's 15-second
    // timeout on the fake clock before the real answer arrives)
    await page.clock.fastForward(2 * 60_000);
    await expect.poll(() => server.weekCalls).toEqual(["2026-11-29", "2026-11-30"]);
    // The new week is shown: Monday the 30th through Sunday the 6th
    await expect(page.getByRole("radio", { name: "30 Kasım" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "6 Aralık" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "29 Kasım" })).toHaveCount(0);
  });
});

test("refetches when the page comes back, once per burst of events, keeping focus and scroll", async ({
  page,
}) => {
  // Tuesday 2026-11-24, 12:00 in Istanbul
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  await page.goto("/aksoy/menu");
  await card(page, 4).focus();
  await page.evaluate(() => window.scrollTo(0, 200));
  const scrollY = await page.evaluate(() => window.scrollY);
  // Away long enough for visibility to count (quick tab switches within 30 s keep the data)
  await page.clock.runFor(31_000);

  // Returning to the tab: visible, focus and online arrive together while the first answer is held
  const held = gate();
  server.hold = held.promise;
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("online"));
  });
  await expect.poll(() => server.weekCalls.length).toBe(2);
  held.open();
  server.hold = null;
  await page.waitForTimeout(200);
  expect(server.weekCalls).toHaveLength(2);
  await expect(card(page, 4)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

  // Restored from the back/forward cache
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect.poll(() => server.weekCalls.length).toBe(3);

  // Focus refetches only data older than five minutes
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(200);
  expect(server.weekCalls).toHaveLength(3);
  await page.clock.runFor(5 * 60_000);
  expect(server.weekCalls).toHaveLength(3);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => server.weekCalls.length).toBe(4);
});

test("gives up on a stalled week request after 15 s, so later events can refetch", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  await page.goto("/aksoy/menu");
  await expect(card(page, 2)).toBeVisible();

  // A request that never answers (a stalled mobile connection)
  const stalled = gate();
  server.hold = stalled.promise;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.weekCalls.length).toBe(2);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(200);
  expect(server.weekCalls).toHaveLength(2);

  await page.clock.runFor(15_000);
  server.hold = null;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.weekCalls.length).toBe(3);
  // The shown week stayed while the request stalled
  await expect(card(page, 2)).toBeVisible();
  stalled.open();
});

test("does not refetch while a selection is being saved; refetches once it settles", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  const saving = gate();
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_select`, async (route: Route) => {
    await saving.promise;
    server.selections.set("2026-11-24", [{ category_id: 2, dish_id: "2026-11-24-2" }]);
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/aksoy/menu");
  await card(page, 2).click();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");

  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(200);
  expect(server.weekCalls).toHaveLength(1);
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");

  saving.open();
  await expect.poll(() => server.weekCalls.length).toBe(2);
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
});

test("a week answer requested before a tap does not undo the tap; the week is fetched again", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_select`, async (route) => {
    server.selections.set("2026-11-24", [{ category_id: 2, dish_id: "2026-11-24-2" }]);
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/aksoy/menu");
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "false");

  // Back to the app: the refetch starts, and its answer (without the tap) is held on the way
  await page.clock.runFor(31_000);
  const held = gate();
  server.hold = held.promise;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => server.weekCalls.length).toBe(2);
  await card(page, 2).click();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => server.selections.size).toBe(1);

  server.hold = null;
  held.open();
  await expect.poll(() => server.weekCalls.length).toBe(3);
  await page.waitForTimeout(200);
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
});

test("after a network error while saving, checks the server and keeps the saved choice without a flicker", async ({
  page,
}, info) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  // The server stores the selection, but the answer is lost on the way back
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_select`, async (route) => {
    server.selections.set("2026-11-24", [{ category_id: 2, dish_id: "2026-11-24-2" }]);
    await route.abort("failed");
  });
  await page.goto("/aksoy/menu");
  await expect(card(page, 2)).toBeEnabled();
  const checking = gate();
  server.hold = checking.promise;
  await card(page, 2).click();

  // While the week is refetched: the choice stays on screen and a neutral status says it is being checked
  await expect.poll(() => server.weekCalls.length).toBe(2);
  await expect(page.getByRole("status").filter({ hasText: "Seçimin kontrol ediliyor" })).toBeVisible();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Bağlantı kurulamadı", { exact: false })).toBeHidden();
  // For visual review: the neutral status above the dishes
  await page.screenshot({ path: info.outputPath("selection-checking.png") });

  server.hold = null;
  checking.open();
  await expect(page.getByText("Seçimin kontrol ediliyor", { exact: false })).toBeHidden();
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
  await expect(page.getByText("Bağlantı kurulamadı", { exact: false })).toBeHidden();
});

test("when the check cannot reach the server either, rolls back and says the choice is unconfirmed", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  await weekServer(page);
  await page.goto("/aksoy/menu");
  await expect(card(page, 2)).toBeEnabled();
  // From here on the connection is gone: the selection and the check both fail
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_select`, (route) => route.abort("failed"));
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_week`, (route) => route.abort("failed"));
  await card(page, 2).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Bağlantı kurulamadı; seçimin kaydedilip kaydedilmediği doğrulanamadı. Bağlantın gelince yeniden seç.",
  );
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Seçimin kontrol ediliyor", { exact: false })).toBeHidden();
});
