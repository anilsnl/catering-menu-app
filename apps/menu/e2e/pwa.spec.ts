// PWA (#24): per-firm manifest, service worker (offline shell, API never cached, updates), the install
// experience (beforeinstallprompt, iOS guide, in-app browsers, standalone, "Not now") and the installed app's
// launch. Real-device behaviour (Android Chrome, iPhone Safari) cannot be verified here; see the PR's manual
// test steps.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import { cspFromHeadersFile } from "@cma/ui/e2e/csp";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { FIRM, QR, SUPABASE, dishName, expect, signedIn, test, today } from "./fixtures.ts";

const ORIGIN = `http://127.0.0.1:${process.env.E2E_PORT ?? 5181}`;
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
/** The tenant name is never hard-coded (tenant-literals.test.ts): read it from tenant.json. */
const TENANT_NAME = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
  ) as { name: string }
).name;
const CSP = cspFromHeadersFile(join(DIST, "_headers"));
/** The installed app's start URL: the firm's sign-in page, without the QR token. */
const START = `/${FIRM.slug}`;
const FIRM_CODE = "7Q4X9M";

/** User agents in the format real devices send. */
const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 389.0.0.29.82 (iPhone15,3; iOS 18_5; tr_TR; tr; scale=3.00; 1290x2796; 754013498)",
  androidInstagram:
    "Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.157 Mobile Safari/537.36 Instagram 389.0.0.42.81 Android (34/14; 480dpi; 1080x2340; samsung; SM-S911B; dm1q; qcom; tr_TR; 754013527)",
};

const dish = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${dishName(n)}`) });
const installCard = (page: Page) => page.getByRole("region", { name: "Uygulama gibi kullan" });
const codeField = (page: Page) => page.getByRole("textbox", { name: "Firma kodu" });

async function login(page: Page, { remember = false } = {}) {
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  if (remember) await page.getByRole("switch", { name: "Bu cihazda beni hatırla" }).check();
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
}

/** `firm_code_login` mock: `FIRM_CODE` resolves to the firm with `token`; other firms by their own code. */
async function mockFirmCode(
  page: Page,
  token = QR,
  others: Record<string, { slug: string; qr: string }> = {},
) {
  const codes: string[] = [];
  await page.route(`${SUPABASE}/rest/v1/rpc/firm_code_login`, async (route) => {
    expect(route.request().method()).toBe("POST");
    const { p_code } = route.request().postDataJSON() as { p_code: string };
    codes.push(p_code);
    const other = others[p_code];
    if (other) return route.fulfill({ json: { ok: true, slug: other.slug, qr_token: other.qr } });
    if (p_code !== FIRM_CODE) return route.fulfill({ json: { ok: false, error: "invalid" } });
    return route.fulfill({ json: { ok: true, slug: FIRM.slug, qr_token: token } });
  });
  return codes;
}

/** Fake of Chromium's `beforeinstallprompt`; `prompt()` calls are counted in `__prompted`. */
async function fakeInstallPrompt(page: Page, outcome: "accepted" | "dismissed" = "accepted") {
  await page.addInitScript((o) => {
    window.addEventListener("load", () => {
      const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & Record<string, unknown>;
      e.prompt = () => {
        (window as unknown as { __prompted: number }).__prompted =
          ((window as unknown as { __prompted?: number }).__prompted ?? 0) + 1;
        return Promise.resolve();
      };
      e.userChoice = Promise.resolve({ outcome: o });
      window.dispatchEvent(e);
    });
  }, outcome);
}

/** Installed app: `display-mode: standalone`. */
async function standalone(page: Page) {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q.includes("display-mode: standalone") ? ({ ...real(q), matches: true } as MediaQueryList) : real(q);
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test.describe("manifest", () => {
  test("firm pages get a runtime manifest: start_url is the firm's sign-in, id and scope are per firm, no QR token", async ({
    page,
    context,
  }) => {
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /^blob:http/);
    const cdp = await context.newCDPSession(page);
    const read = async () => {
      const r = (await cdp.send("Page.getAppManifest" as never)) as {
        url: string;
        errors: unknown[];
        data: string;
      };
      return { url: r.url, errors: r.errors, data: r.data, manifest: JSON.parse(r.data) };
    };
    const firm = await read();
    expect(firm.errors).toEqual([]);
    expect(firm.manifest).toMatchObject({
      id: `${ORIGIN}/${FIRM.slug}`,
      start_url: `${ORIGIN}${START}`,
      scope: `${ORIGIN}/${FIRM.slug}`,
      name: TENANT_NAME,
      short_name: TENANT_NAME,
      display: "standalone",
      theme_color: "#000000",
    });
    // The manifest leaves the page (WebAPK minting, OS launcher): the QR token must never be in it
    expect(firm.data).not.toContain(QR);
    expect(((await cdp.send("Page.getAppId" as never)) as { appId: string }).appId).toBe(
      `${ORIGIN}/${FIRM.slug}`,
    );

    // Icons: 192, 512 and maskable; PNG files of the declared size
    const icons = firm.manifest.icons as { src: string; sizes: string; purpose: string }[];
    expect(icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
    for (const icon of icons) {
      const res = await page.request.get(icon.src);
      expect(res.headers()["content-type"]).toBe("image/png");
      const png = await res.body();
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
    // iOS: home screen icon, theme color, status bar
    const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    const touchPng = await (await page.request.get(touch!)).body();
    expect(touchPng.readUInt32BE(16)).toBe(180);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");
    await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute(
      "content",
      "black",
    );

    // Another firm's address switches the manifest to that firm; non-firm pages use the build manifest
    await page.goto("/baska-firma?q=baska-token");
    await expect.poll(async () => (await read()).manifest.start_url).toBe(`${ORIGIN}/baska-firma`);
    expect((await read()).data).not.toContain("baska-token");
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    expect((await read()).manifest).toMatchObject({ id: "/", start_url: "/", scope: "/" });
    expect(((await cdp.send("Page.getAppId" as never)) as { appId: string }).appId).toBe(`${ORIGIN}/`);
  });

  test("installability (instead of Lighthouse): Chrome reports no errors and fires beforeinstallprompt", async () => {
    // Playwright contexts are incognito; installability needs a persistent profile
    const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "cma-pwa-")), {
      channel: "chrome",
      headless: true,
      serviceWorkers: "allow",
      baseURL: ORIGIN,
    });
    try {
      await ctx.route(`${SUPABASE}/**`, (route) =>
        route.fulfill({ json: { ok: true, firm: FIRM, kvkk_url: null } }),
      );
      await ctx.route(`${ORIGIN}/**`, async (route) => {
        if (route.request().resourceType() !== "document") return route.fallback();
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": CSP } });
      });
      const page = await ctx.newPage();
      await page.addInitScript(() =>
        window.addEventListener("beforeinstallprompt", () => {
          (window as unknown as { __bip: boolean }).__bip = true;
        }),
      );
      const violations: string[] = [];
      page.on("console", (m) => /Content Security Policy/i.test(m.text()) && violations.push(m.text()));
      for (const path of [`/${FIRM.slug}?q=${QR}`, "/"]) {
        await page.goto(path);
        await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
        const cdp = await ctx.newCDPSession(page);
        await expect
          .poll(async () => (await cdp.send("Page.getInstallabilityErrors" as never)) as unknown, {
            timeout: 10_000,
          })
          .toEqual({ installabilityErrors: [] });
        await page.waitForFunction(() => (window as unknown as { __bip?: boolean }).__bip === true);
        await cdp.detach();
      }
      expect(violations).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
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
  /** Everything in Cache Storage: URL and, for text, the body. */
  const cached = (page: Page) =>
    page.evaluate(async () => {
      const out: { cache: string; url: string; body: string }[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          const res = await cache.match(req);
          const type = res?.headers.get("content-type") ?? "";
          const body = /text|javascript|json|svg/.test(type) ? ((await res?.text()) ?? "") : "";
          out.push({ cache: name, url: req.url, body });
        }
      }
      return out;
    });

  test("the shell opens offline: the offline screen blocks selection and closes when back online", async ({
    page,
    context,
    mock,
  }, info) => {
    await cspForWorker(context);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await controlled(page);

    // The connection drops on an open page: the screen opens and the menu beneath is inert
    await context.setOffline(true);
    const offline = page.getByRole("dialog", { name: "Bağlantı yok" });
    await expect(offline).toBeVisible();
    await expect(offline).toContainText("Seçimlerin çevrimdışıyken kaydedilmez.");
    const box = (await dish(page, 0).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.press("Escape");
    await expect(offline).toBeVisible();
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.screenshot({ path: info.outputPath("offline.png") });
    expect(mock.calls.filter((c) => c.fn === "employee_select")).toEqual([]);

    // Reloading offline: the shell comes from the service worker cache
    const shell = page.waitForResponse((r) => r.request().resourceType() === "document");
    await page.reload();
    expect((await shell).fromServiceWorker()).toBe(true);
    await expect(offline).toBeVisible();

    await context.setOffline(false);
    await expect(offline).toBeHidden();
  });

  test("API and RPC requests bypass the service worker; tokens and personal data never reach the cache", async ({
    page,
    context,
    mock,
  }) => {
    await cspForWorker(context);
    const rpc: { url: string; fromSw: boolean }[] = [];
    page.on("response", (r) => {
      if (r.url().startsWith(SUPABASE)) rpc.push({ url: r.url(), fromSw: r.fromServiceWorker() });
    });
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await controlled(page);
    await page.goto(`/${FIRM.slug}?q=${QR}`); // now under service worker control
    await login(page, { remember: true });
    await dish(page, 0).click();
    await expect.poll(() => mock.selections.get(today())?.size).toBe(1);
    await page.reload();
    await expect(dish(page, 0)).toHaveAttribute("aria-pressed", "true");

    const fns = new Set(mock.calls.map((c) => c.fn));
    for (const fn of ["firm_login_info", "employee_login", "employee_week", "employee_select"])
      expect(fns).toContain(fn);
    expect(rpc.length).toBeGreaterThan(4);
    expect(rpc.filter((r) => r.fromSw)).toEqual([]);

    const entries = await cached(page);
    expect(entries.length).toBeGreaterThan(5);
    expect(entries.filter((e) => !/^cma-[0-9a-f]{12}$/.test(e.cache)).map((e) => e.cache)).toEqual([]);
    expect(entries.filter((e) => new URL(e.url).origin !== ORIGIN).map((e) => e.url)).toEqual([]);
    expect(entries.filter((e) => /rpc|rest\/v1|auth\/v1|storage\/v1/.test(e.url)).map((e) => e.url)).toEqual(
      [],
    );
    // No cache key carries a query string (the QR link's ?q=) and no entry holds the session token, the QR
    // token or menu data (a dish name)
    expect(entries.filter((e) => new URL(e.url).search !== "").map((e) => e.url)).toEqual([]);
    for (const secret of ["oturum-token", QR, dishName(2)])
      expect(
        entries.filter((e) => e.url.includes(secret) || e.body.includes(secret)).map((e) => e.url),
      ).toEqual([]);
  });

  test("update: the new version activates, old caches are deleted, the open page moves on with Reload", async ({
    page,
    context,
  }, info) => {
    await cspForWorker(context);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await controlled(page);
    expect(await page.evaluate(() => caches.keys())).toHaveLength(1);

    // A new version is published: the entry script got a new name and the service worker a new file list.
    // The browser's own service worker script request cannot be intercepted, so the new version is written to
    // dist under a separate name and registered for the same scope (same update algorithm: install → activate
    // → claim).
    const tag = `${info.project.name}-${Date.now()}`;
    const version = `next${tag.replace(/\W/g, "")}`;
    const entry = /src="(\/assets\/index-[^"]+\.js)"/.exec(
      readFileSync(join(DIST, "index.html"), "utf8"),
    )![1]!;
    const nextEntry = `/assets/index-next-${tag}.js`;
    const nextSw = `/sw-next-${tag}.js`;
    const sw = readFileSync(join(DIST, "sw.js"), "utf8")
      .replace(/const VERSION = "\w+"/, `const VERSION = "${version}"`)
      .replace(entry, nextEntry);
    writeFileSync(join(DIST, nextEntry.slice(1)), readFileSync(join(DIST, entry.slice(1))));
    writeFileSync(join(DIST, nextSw.slice(1)), sw);
    try {
      await page.evaluate(() => {
        (window as unknown as { __oldPage: boolean }).__oldPage = true;
      });
      await page.evaluate(
        (url) => navigator.serviceWorker.register(url, { scope: "/" }).then(() => undefined),
        nextSw,
      );

      const toast = page.getByRole("status").filter({ hasText: "Uygulamanın yeni sürümü hazır." });
      await expect(toast).toBeVisible();
      expect(await page.evaluate(() => caches.keys())).toEqual([`cma-${version}`]);
      expect(axeSummary(await axe(page))).toEqual([]);

      await toast.getByRole("button", { name: "Yenile" }).click();
      await expect(dish(page, 0)).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { __oldPage?: boolean }).__oldPage),
      ).toBeUndefined();
      await expect(toast).toBeHidden();
    } finally {
      rmSync(join(DIST, nextEntry.slice(1)), { force: true });
      rmSync(join(DIST, nextSw.slice(1)), { force: true });
    }
  });
});

test.describe("install", () => {
  test("Chromium: card after sign-in; Install opens the system prompt with one tap", async ({
    page,
  }, info) => {
    await fakeInstallPrompt(page, "accepted");
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(installCard(page)).toHaveCount(0); // not offered on the sign-in screen
    await login(page);

    const card = installCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText(`açınca doğrudan ${FIRM.name} girişi gelsin`);
    const install = card.getByRole("button", { name: "Yükle" });
    const later = card.getByRole("button", { name: "Şimdi değil" });
    for (const b of [install, later]) {
      const box = (await b.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.screenshot({ path: info.outputPath("install-card.png") });

    await install.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __prompted?: number }).__prompted))
      .toBe(1);
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("cma.install.done"))).toBe("1");
  });

  test("Chromium: dismissing the system prompt snoozes the offer", async ({ page }) => {
    await fakeInstallPrompt(page, "dismissed");
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await login(page);
    await installCard(page).getByRole("button", { name: "Yükle" }).click();
    await expect(installCard(page)).toHaveCount(0);
    const until = Number(await page.evaluate(() => localStorage.getItem("cma.install.snoozeUntil")));
    expect(until).toBeGreaterThan(Date.now() + 13 * 86_400_000);
  });

  test("with an existing session, offered after the first selection", async ({ page }) => {
    await fakeInstallPrompt(page);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await expect(installCard(page)).toHaveCount(0);
    await dish(page, 0).click();
    await expect(installCard(page)).toBeVisible();
  });

  test("Not now closes the card and hides it for 14 days", async ({ page }) => {
    await fakeInstallPrompt(page);
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await login(page, { remember: true });
    await installCard(page).getByRole("button", { name: "Şimdi değil" }).click();
    await expect(installCard(page)).toHaveCount(0);
    const until = Number(await page.evaluate(() => localStorage.getItem("cma.install.snoozeUntil")));
    expect(until).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect(until).toBeLessThan(Date.now() + 15 * 86_400_000);
    // First selection in a new page load: still not offered
    await page.reload();
    await dish(page, 0).click();
    await expect(dish(page, 0)).toHaveAttribute("aria-pressed", "true");
    await expect(installCard(page)).toHaveCount(0);
  });

  test("never shown in the installed app (standalone)", async ({ page }) => {
    await standalone(page);
    await fakeInstallPrompt(page);
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await login(page);
    await dish(page, 0).click();
    await expect(dish(page, 0)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    await expect(installCard(page)).toHaveCount(0);
  });

  test.describe("iOS Safari", () => {
    test.use({ userAgent: UA.iphoneSafari });

    test("Install opens the Share → Add to Home Screen guide", async ({ page }, info) => {
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      await login(page);
      const install = installCard(page).getByRole("button", { name: "Yükle" });
      await install.click();
      const guide = page.getByRole("dialog", { name: "Ana ekrana ekle" });
      await expect(guide).toBeVisible();
      const steps = guide.getByRole("listitem");
      await expect(steps).toHaveCount(2);
      await expect(steps.nth(0)).toContainText("Paylaş simgesine dokun");
      await expect(steps.nth(0)).toContainText("iOS 26");
      await expect(steps.nth(1)).toContainText("“Ana Ekrana Ekle”yi seç");
      expect(axeSummary(await axe(page))).toEqual([]);
      expect(await hasHorizontalScroll(page)).toBe(false);
      await page.screenshot({ path: info.outputPath("ios-guide.png") });
      await guide.getByRole("button", { name: "Tamam" }).click();
      await expect(guide).toBeHidden();
      // The card stays; focus returns to the button that opened the guide
      await expect(install).toBeFocused();
    });
  });

  test.describe("in-app browser (Android)", () => {
    test.use({ userAgent: UA.androidInstagram });

    test("Open in Chrome is an intent link to the firm's page, without the QR token", async ({ page }) => {
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      await login(page);
      const card = page.getByRole("region", { name: "Tarayıcıda aç" });
      await expect(card).toContainText("başka bir uygulamanın içinde açıldı");
      const href = await card.getByRole("link", { name: "Chrome'da aç" }).getAttribute("href");
      const host = new URL(ORIGIN).host;
      expect(href).toBe(
        `intent://${host}/${FIRM.slug}#Intent;scheme=http;package=com.android.chrome;` +
          `S.browser_fallback_url=${encodeURIComponent(`${ORIGIN}/${FIRM.slug}`)};end`,
      );
      expect(await page.content()).not.toContain(QR);
      expect(axeSummary(await axe(page))).toEqual([]);
    });
  });

  test.describe("in-app browser (iOS)", () => {
    test.use({ userAgent: UA.iphoneInstagram });

    test("explains Open in Safari and copies the firm's link, without the QR token", async ({
      page,
      context,
    }, info) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      await login(page);
      const card = page.getByRole("region", { name: "Tarayıcıda aç" });
      await expect(card).toContainText("“Safari'de aç”ı seç");
      await card.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
      await expect(card.getByRole("status")).toContainText("Bağlantı kopyalandı");
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${ORIGIN}/${FIRM.slug}`);
      expect(axeSummary(await axe(page))).toEqual([]);
      await page.screenshot({ path: info.outputPath("in-app-browser-ios.png") });
    });
  });
});

test.describe("installed app", () => {
  test("launching from the home screen opens the firm's sign-in; remember me keeps the session", async ({
    page,
  }) => {
    await standalone(page);
    // Closing the app ends its tab session: the next launch starts with empty sessionStorage (cleared before
    // the app's scripts run) while localStorage stays
    await page.addInitScript(() => {
      if (localStorage.getItem("e2e.relaunch") !== "1") return;
      localStorage.removeItem("e2e.relaunch");
      sessionStorage.clear();
    });
    const relaunch = async () => {
      await page.evaluate(() => localStorage.setItem("e2e.relaunch", "1"));
      await page.goto(START);
    };
    const title = page.getByRole("heading", { level: 1 });
    // Android: Chrome and the installed app share storage, so the token from the QR scan is on the device
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await expect(title).toHaveText("Bugün ne yemek istersin?");
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(page).toHaveURL(`${ORIGIN}/${FIRM.slug}`); // the token is removed from the address

    await relaunch();
    await expect(title).toHaveText("Bugün ne yemek istersin?");
    await expect(page.getByText(FIRM.name)).toBeVisible();

    // Remember me off: signing in is required again after a relaunch
    await login(page);
    await expect(dish(page, 0)).toBeVisible(); // the week has loaded: nothing is in flight
    await relaunch();
    await expect(title).toHaveText("Bugün ne yemek istersin?");
    await expect(page.getByLabel("Soyad")).toBeVisible();

    // On: a relaunch goes straight to the menu
    await login(page, { remember: true });
    await expect(dish(page, 0)).toBeVisible();
    await relaunch();
    await expect(title).toHaveText("Bugün");
    await expect(page).toHaveURL(`${ORIGIN}/${FIRM.slug}/menu`);
  });

  test("first launch with empty storage (iOS home screen app) asks for the firm code once, then signs in", async ({
    page,
    mock,
  }, info) => {
    await standalone(page);
    const codes = await mockFirmCode(page);
    await page.goto(START);

    const title = page.getByRole("heading", { level: 1, name: "Firmanı doğrula" });
    await expect(title).toBeVisible();
    await expect(page.getByText("Menüyü bu cihazda ilk kez açıyorsun.")).toBeVisible();
    // Without a token there is nothing to check: no firm_login_info request with an empty token
    expect(mock.calls.filter((c) => c.fn === "firm_login_info")).toEqual([]);
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.screenshot({ path: info.outputPath("verify-firm.png"), fullPage: true });

    await codeField(page).fill("7q4-x9m");
    await page.getByRole("button", { name: "Devam et" }).click();
    await expect(page.getByText(FIRM.name)).toBeVisible();
    expect(codes).toEqual([FIRM_CODE]);
    // The sign-in form takes over in place: focus moves to its heading, the address never shows the token
    await expect(page.getByRole("heading", { level: 1, name: "Bugün ne yemek istersin?" })).toBeFocused();
    await expect(page).toHaveURL(`${ORIGIN}${START}`);
    expect(await page.evaluate((slug) => localStorage.getItem(`cma.qr.${slug}`), FIRM.slug)).toBe(QR);
    const tokens = mock.calls.filter((c) => c.fn === "firm_login_info").map((c) => c.args.p_qr_token);
    expect(tokens).toEqual([QR]);

    await login(page, { remember: true });
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(START);
    await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
  });

  test("after a QR renewal the invalid-QR screen offers the firm code; the new code replaces the stored token", async ({
    page,
  }, info) => {
    await standalone(page);
    await page.addInitScript(
      (slug) => localStorage.setItem(`cma.qr.${slug}`, "renewed-old-token"),
      FIRM.slug,
    );
    await mockFirmCode(page);
    await page.goto(START);
    await expect(page.getByRole("heading", { level: 1, name: "Bu QR kodu geçersiz" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Firma kodunu gir" })).toBeVisible();
    expect(axeSummary(await axe(page))).toEqual([]);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.screenshot({ path: info.outputPath("invalid-qr-recovery.png"), fullPage: true });

    await codeField(page).fill(FIRM_CODE);
    await page.getByRole("button", { name: "Devam et" }).click();
    await expect(page.getByLabel("Soyad")).toBeVisible();
    expect(await page.evaluate((slug) => localStorage.getItem(`cma.qr.${slug}`), FIRM.slug)).toBe(QR);
    await login(page);
  });

  test("a code for another firm opens that firm's sign-in", async ({ page }) => {
    await mockFirmCode(page, QR, { K2P8RT: { slug: "baska-firma", qr: "baska-token" } });
    await page.goto(START);
    await codeField(page).fill("K2P-8RT");
    await page.getByRole("button", { name: "Devam et" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/baska-firma`);
    expect(await page.evaluate(() => localStorage.getItem("cma.qr.baska-firma"))).toBe("baska-token");
  });
});
