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
    await route.fulfill({ json: { ok: true, week_start: start, categories: CATEGORIES, days } });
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

test("refetches the week when the tenant's day changes at midnight, and not before", async ({ page }) => {
  // Tuesday 2026-11-24, 23:58 in Istanbul
  await page.clock.install({ time: new Date("2026-11-24T20:58:00Z") });
  const server = await weekServer(page);
  await page.goto("/aksoy/menu");
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  expect(server.weekCalls).toEqual(["2026-11-24"]);

  await page.clock.runFor(60_000);
  expect(server.weekCalls).toEqual(["2026-11-24"]);

  await page.clock.runFor(2 * 60_000);
  await expect.poll(() => server.weekCalls).toEqual(["2026-11-24", "2026-11-25"]);
  await expect(page.getByRole("radio", { name: "25 Kasım" })).toBeChecked();
});

test("refetches the next week when Sunday turns into Monday", async ({ page }) => {
  // Sunday 2026-11-29, 23:59 in Istanbul
  await page.clock.install({ time: new Date("2026-11-29T20:59:00Z") });
  const server = await weekServer(page);
  await page.goto("/aksoy/menu");
  await expect(page.getByRole("radio", { name: "29 Kasım" })).toBeChecked();

  await page.clock.runFor(2 * 60_000);
  await expect.poll(() => server.weekCalls).toEqual(["2026-11-29", "2026-11-30"]);
  // The new week is shown: Monday the 30th through Sunday the 6th
  await expect(page.getByRole("radio", { name: "30 Kasım" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "6 Aralık" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "29 Kasım" })).toHaveCount(0);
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

test("after a network error while saving, shows what the server actually stored", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T09:00:00Z") });
  const server = await weekServer(page);
  // The server stores the selection, but the answer is lost on the way back
  await page.route(`${SUPABASE}/rest/v1/rpc/employee_select`, async (route) => {
    server.selections.set("2026-11-24", [{ category_id: 2, dish_id: "2026-11-24-2" }]);
    await route.abort("failed");
  });
  await page.goto("/aksoy/menu");
  await card(page, 2).click();

  await expect.poll(() => server.weekCalls.length).toBe(2);
  await expect(card(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 / 4 seçildi")).toBeVisible();
  // The selection was saved after all: no "not saved" error stays on screen
  await expect(page.getByText("Bağlantı kurulamadı", { exact: false })).toBeHidden();
});
