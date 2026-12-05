// Admin PWA (#24): installable on tablets. Manifest and installability, service worker (own build files only;
// Supabase responses and personal data never reach the cache) and the update notice.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { axe, axeSummary } from "@cma/ui/e2e/axe";
import { cspFromHeadersFile } from "@cma/ui/e2e/csp";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";

const ORIGIN = `http://127.0.0.1:${process.env.E2E_PORT ?? 5180}`;
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
/** The tenant name is never hard-coded (tenant-literals.test.ts): read it from tenant.json. */
const TENANT_NAME = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
  ) as { name: string }
).name;
const CSP = cspFromHeadersFile(join(DIST, "_headers"));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("manifest: installable with the tenant name and icons; Chrome reports no errors and fires beforeinstallprompt", async ({
  page,
}) => {
  await page.goto("/giris");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    id: "/",
    start_url: "/",
    scope: "/",
    name: `${TENANT_NAME} Yönetim`,
    short_name: "Yönetim",
    display: "standalone",
    theme_color: "#000000",
  });
  expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual([
    "192x192 any",
    "512x512 any",
    "512x512 maskable",
  ]);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/tenant/assets/apple-touch-icon.png",
  );

  // Installability (instead of Lighthouse): Playwright contexts are incognito, so use a persistent profile
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "cma-admin-pwa-")), {
    channel: "chrome",
    headless: true,
    serviceWorkers: "allow",
    baseURL: ORIGIN,
  });
  try {
    await ctx.route(`${SUPABASE}/**`, (route) => route.fulfill({ status: 401, json: {} }));
    await ctx.route(`${ORIGIN}/**`, async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": CSP } });
    });
    const p = await ctx.newPage();
    await p.addInitScript(() =>
      window.addEventListener("beforeinstallprompt", () => {
        (window as unknown as { __bip: boolean }).__bip = true;
      }),
    );
    await p.goto("/giris");
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const cdp = await ctx.newCDPSession(p);
    await expect
      .poll(async () => (await cdp.send("Page.getInstallabilityErrors" as never)) as unknown, {
        timeout: 10_000,
      })
      .toEqual({ installabilityErrors: [] });
    await p.waitForFunction(() => (window as unknown as { __bip?: boolean }).__bip === true);
  } finally {
    await ctx.close();
  }
});

test.describe("service worker", () => {
  test.use({ serviceWorkers: "allow" });

  /** Requests made by the service worker bypass page.route: add the CSP to shell (HTML) responses per context. */
  async function cspForWorker(context: BrowserContext) {
    await context.route(`${ORIGIN}/**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      if (/^\/(assets|tenant)\/|\.(js|webmanifest)$/.test(pathname)) return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": CSP } });
    });
  }
  const controlled = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  test("caches only its own build files; Supabase requests and the session never reach the cache", async ({
    page,
    context,
  }) => {
    await cspForWorker(context);
    const supabase: boolean[] = [];
    page.on("response", (r) => r.url().startsWith(SUPABASE) && supabase.push(r.fromServiceWorker()));
    await signInAs(page, "admin");
    await page.goto("/");
    await controlled(page);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/ayarlar");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    expect(supabase.length).toBeGreaterThan(0);
    expect(supabase.filter(Boolean)).toEqual([]);
    const entries = await page.evaluate(async () => {
      const out: { url: string; body: string }[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          const res = await cache.match(req);
          const type = res?.headers.get("content-type") ?? "";
          out.push({
            url: req.url,
            body: /text|javascript|json/.test(type) ? ((await res?.text()) ?? "") : "",
          });
        }
      }
      return out;
    });
    expect(entries.length).toBeGreaterThan(3);
    expect(entries.filter((e) => new URL(e.url).origin !== ORIGIN).map((e) => e.url)).toEqual([]);
    // A lazy screen chunk is cached when requested (it was not part of the initial load)
    expect(entries.some((e) => /\/assets\/.+\.js$/.test(e.url) && !e.body.startsWith("<!doctype"))).toBe(
      true,
    );
    expect(entries.filter((e) => new URL(e.url).search !== "").map((e) => e.url)).toEqual([]);
    for (const secret of ["yenile-00000000", "imza", "admin@test.local"])
      expect(entries.filter((e) => e.body.includes(secret)).map((e) => e.url)).toEqual([]);
  });

  test("update: a notice for the new version; never reloads in the background, moves on with Reload", async ({
    page,
    context,
  }, info) => {
    await cspForWorker(context);
    await signInAs(page, "admin");
    await page.goto("/ayarlar");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await controlled(page);

    // A new version: the entry script got a new name. The browser's own service worker script request cannot be
    // intercepted, so the new version is written to dist under a separate name and registered for the same
    // scope (install → activate → claim).
    const tag = `${info.project.name}${Date.now()}`;
    const entry = /src="(\/assets\/index-[^"]+\.js)"/.exec(
      readFileSync(join(DIST, "index.html"), "utf8"),
    )![1]!;
    const nextEntry = `/assets/index-next-${tag}.js`;
    const nextSw = `/sw-next-${tag}.js`;
    writeFileSync(join(DIST, nextEntry.slice(1)), readFileSync(join(DIST, entry.slice(1))));
    writeFileSync(
      join(DIST, nextSw.slice(1)),
      readFileSync(join(DIST, "sw.js"), "utf8")
        .replace(/const VERSION = "\w+"/, `const VERSION = "next${tag}"`)
        .replace(entry, nextEntry),
    );
    try {
      await page.evaluate(() => {
        (window as unknown as { __oldPage: boolean }).__oldPage = true;
      });
      await page.evaluate(
        (url) => navigator.serviceWorker.register(url, { scope: "/" }).then(() => undefined),
        nextSw,
      );
      const toast = page.getByRole("status").filter({ hasText: "Panelin yeni sürümü hazır." });
      await expect(toast).toBeVisible();
      expect(await page.evaluate(() => caches.keys())).toEqual([`cma-next${tag}`]);
      expect(axeSummary(await axe(page))).toEqual([]);
      // Not reloaded by itself: changes in an open form are not lost
      expect(await page.evaluate(() => (window as unknown as { __oldPage?: boolean }).__oldPage)).toBe(true);
      await toast.getByRole("button", { name: "Yenile" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { __oldPage?: boolean }).__oldPage),
      ).toBeUndefined();
    } finally {
      rmSync(join(DIST, nextEntry.slice(1)), { force: true });
      rmSync(join(DIST, nextSw.slice(1)), { force: true });
    }
  });
});
