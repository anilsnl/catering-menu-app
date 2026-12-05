// PWA (#24): firmaya bağlı manifest, service worker (çevrimdışı kabuk, API önbelleğe girmez, güncelleme) ve
// "Yükle" deneyimi (beforeinstallprompt, iOS rehberi, uygulama içi tarayıcı, standalone, "Şimdi değil").
// Gerçek cihaz (Android Chrome, iPhone Safari) davranışı burada doğrulanamaz; PR'daki adımlarla denenir.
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
/** Kodda tenant adı yazılmaz (tenant-literals.test.ts): tenant.json'dan. */
const TENANT_NAME = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL("../../../tenants/aroma-yemek/tenant.json", import.meta.url)), "utf8"),
  ) as { name: string }
).name;
const CSP = cspFromHeadersFile(join(DIST, "_headers"));
const START = `/${FIRM.slug}?q=${QR}&uygulama=1`;

/** Gerçek cihazlardan alınmış biçimde kullanıcı ajanları. */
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

async function login(page: Page, { remember = false } = {}) {
  await page.getByLabel("Soyad").fill("Yılmaz");
  await page.getByLabel("Telefonunun son 4 hanesi").fill("4521");
  if (remember) await page.getByRole("switch", { name: "Bu cihazda beni hatırla" }).check();
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
}

/** Chromium'un `beforeinstallprompt` olayının taklidi; `prompt()` çağrıları `__prompted`'da sayılır. */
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

/** Kurulu uygulama: `display-mode: standalone`. */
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
  test("firma sayfasında manifest çalışma zamanında: start_url firmanın girişi, id ve scope firmaya özel", async ({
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
      return { url: r.url, errors: r.errors, manifest: JSON.parse(r.data) };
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
    expect(((await cdp.send("Page.getAppId" as never)) as { appId: string }).appId).toBe(
      `${ORIGIN}/${FIRM.slug}`,
    );

    // İkonlar: 192, 512, maskable; dosyalar PNG ve beyan edilen boyutta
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
    // iOS: ana ekran ikonu, tema rengi, durum çubuğu
    const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    const touchPng = await (await page.request.get(touch!)).body();
    expect(touchPng.readUInt32BE(16)).toBe(180);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");
    await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute(
      "content",
      "black",
    );

    // Başka firmanın adresi: manifest o firmaya geçer; firma dışı sayfada build'deki manifest
    await page.goto("/baska-firma?q=baska-token");
    await expect
      .poll(async () => (await read()).manifest.start_url)
      .toBe(`${ORIGIN}/baska-firma?q=baska-token&uygulama=1`);
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    expect((await read()).manifest).toMatchObject({ id: "/", start_url: "/", scope: "/" });
    expect(((await cdp.send("Page.getAppId" as never)) as { appId: string }).appId).toBe(`${ORIGIN}/`);
  });

  test("kurulabilirlik ölçütleri (Lighthouse yerine): Chrome hata vermez, beforeinstallprompt gelir", async () => {
    // Playwright bağlamları gizli moddadır ("in-incognito"); ölçüt için kalıcı profil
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

  /** SW'nin kendi istekleri page.route'a uğramaz: kabuk (HTML) yanıtlarına CSP bağlam düzeyinde eklenir. */
  async function cspForWorker(context: BrowserContext) {
    await context.route(`${ORIGIN}/**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      if (/^\/(assets|tenant)\/|\.(js|webmanifest)$/.test(pathname)) return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": CSP } });
    });
  }
  const controlled = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  /** Önbellekteki her şey: adres ve (metinse) içerik. */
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

  test("kabuk çevrimdışı açılır: 'Bağlantı yok' ekranı, seçim yapılamaz; bağlantı gelince kalkar", async ({
    page,
    context,
    mock,
  }, info) => {
    await cspForWorker(context);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await controlled(page);

    // Açık sayfada bağlantı gider: ekran açılır, altındaki menü etkisizdir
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
    await page.screenshot({ path: info.outputPath("cevrimdisi.png") });
    expect(mock.calls.filter((c) => c.fn === "employee_select")).toEqual([]);

    // Sayfa çevrimdışı yeniden açılır: kabuk service worker önbelleğinden gelir
    const shell = page.waitForResponse((r) => r.request().resourceType() === "document");
    await page.reload();
    expect((await shell).fromServiceWorker()).toBe(true);
    await expect(offline).toBeVisible();

    await context.setOffline(false);
    await expect(offline).toBeHidden();
  });

  test("API ve RPC istekleri service worker'dan geçmez; oturum token'ı ve kişisel veri önbelleğe girmez", async ({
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
    await page.reload(); // artık service worker denetiminde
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
    // Oturum token'ı, QR token'ı ve menü yanıtındaki veri (yemek adı) hiçbir önbellek girdisinde yok
    for (const secret of ["oturum-token", QR, dishName(2)])
      expect(entries.filter((e) => e.body.includes(secret)).map((e) => e.url)).toEqual([]);
  });

  test("güncelleme: yeni sürüm etkinleşir, eski önbellek silinir, açık sayfa 'Yenile' ile yeni sürüme geçer", async ({
    page,
    context,
  }, info) => {
    await cspForWorker(context);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await controlled(page);
    expect(await page.evaluate(() => caches.keys())).toHaveLength(1);

    // Yeni sürüm yayınlandı: giriş betiğinin adı değişti, service worker yeni listeyle geliyor. Tarayıcının
    // service worker betiği isteği taklit edilemediği için yeni sürüm dist'e ayrı adla yazılır ve aynı kapsama
    // kaydedilir (aynı güncelleme algoritması: kur → etkinleş → devral).
    const tag = `${info.project.name}-${Date.now()}`;
    const entry = /src="(\/assets\/index-[^"]+\.js)"/.exec(
      readFileSync(join(DIST, "index.html"), "utf8"),
    )![1]!;
    const nextEntry = `/assets/index-yeni-${tag}.js`;
    const nextSw = `/sw-yeni-${tag}.js`;
    const sw = readFileSync(join(DIST, "sw.js"), "utf8")
      .replace(/const VERSION = "\w+"/, `const VERSION = "yeni${tag.replace(/\W/g, "")}"`)
      .replace(entry, nextEntry);
    writeFileSync(join(DIST, nextEntry.slice(1)), readFileSync(join(DIST, entry.slice(1))));
    writeFileSync(join(DIST, nextSw.slice(1)), sw);
    try {
      await page.evaluate(() => {
        (window as unknown as { __eskiSayfa: boolean }).__eskiSayfa = true;
      });
      await page.evaluate(
        (url) => navigator.serviceWorker.register(url, { scope: "/" }).then(() => undefined),
        nextSw,
      );

      const toast = page.getByRole("status").filter({ hasText: "Uygulamanın yeni sürümü hazır." });
      await expect(toast).toBeVisible();
      expect(await page.evaluate(() => caches.keys())).toEqual([`cma-yeni${tag.replace(/\W/g, "")}`]);
      expect(axeSummary(await axe(page))).toEqual([]);

      await toast.getByRole("button", { name: "Yenile" }).click();
      await expect(dish(page, 0)).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { __eskiSayfa?: boolean }).__eskiSayfa),
      ).toBeUndefined();
      await expect(toast).toBeHidden();
    } finally {
      rmSync(join(DIST, nextEntry.slice(1)), { force: true });
      rmSync(join(DIST, nextSw.slice(1)), { force: true });
    }
  });
});

test.describe("Yükle", () => {
  test("Chromium: girişten sonra kart; 'Yükle' tek dokunuşla sistem penceresini açar", async ({
    page,
  }, info) => {
    await fakeInstallPrompt(page, "accepted");
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(installCard(page)).toHaveCount(0); // giriş ekranında önerilmez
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
    await page.screenshot({ path: info.outputPath("yukle-karti.png") });

    await install.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __prompted?: number }).__prompted))
      .toBe(1);
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("cma.install.done"))).toBe("1");
  });

  test("Chromium: sistem penceresinde vazgeçilirse bir süre önerilmez", async ({ page }) => {
    await fakeInstallPrompt(page, "dismissed");
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await login(page);
    await installCard(page).getByRole("button", { name: "Yükle" }).click();
    await expect(installCard(page)).toHaveCount(0);
    const until = Number(await page.evaluate(() => localStorage.getItem("cma.install.snoozeUntil")));
    expect(until).toBeGreaterThan(Date.now() + 13 * 86_400_000);
  });

  test("oturum açıkken ilk seçimden sonra önerilir", async ({ page }) => {
    await fakeInstallPrompt(page);
    await signedIn(page);
    await page.goto("/aksoy/menu");
    await expect(dish(page, 0)).toBeVisible();
    await expect(installCard(page)).toHaveCount(0);
    await dish(page, 0).click();
    await expect(installCard(page)).toBeVisible();
  });

  test("'Şimdi değil': kart kapanır ve 14 gün gösterilmez", async ({ page }) => {
    await fakeInstallPrompt(page);
    await page.goto(`/${FIRM.slug}?q=${QR}`);
    await login(page, { remember: true });
    await installCard(page).getByRole("button", { name: "Şimdi değil" }).click();
    await expect(installCard(page)).toHaveCount(0);
    const until = Number(await page.evaluate(() => localStorage.getItem("cma.install.snoozeUntil")));
    expect(until).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect(until).toBeLessThan(Date.now() + 15 * 86_400_000);
    // Yeni oturumda ilk seçim: yine önerilmez
    await page.reload();
    await dish(page, 0).click();
    await expect(dish(page, 0)).toHaveAttribute("aria-pressed", "true");
    await expect(installCard(page)).toHaveCount(0);
  });

  test("kurulu uygulamada (standalone) hiç gösterilmez", async ({ page }) => {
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

    test("'Yükle' Paylaş → Ana Ekrana Ekle rehberini açar", async ({ page }, info) => {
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
      await page.screenshot({ path: info.outputPath("ios-rehber.png") });
      await guide.getByRole("button", { name: "Tamam" }).click();
      await expect(guide).toBeHidden();
      // Kart yerinde; odak rehberi açan düğmeye döner
      await expect(install).toBeFocused();
    });
  });

  test.describe("uygulama içi tarayıcı (Android)", () => {
    test.use({ userAgent: UA.androidInstagram });

    test("Chrome'da aç: firmanın giriş adresine intent bağlantısı", async ({ page }) => {
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      await login(page);
      const card = page.getByRole("region", { name: "Tarayıcıda aç" });
      await expect(card).toContainText("başka bir uygulamanın içinde açıldı");
      const href = await card.getByRole("link", { name: "Chrome'da aç" }).getAttribute("href");
      const host = new URL(ORIGIN).host;
      expect(href).toBe(
        `intent://${host}/${FIRM.slug}?q=${QR}#Intent;scheme=http;package=com.android.chrome;` +
          `S.browser_fallback_url=${encodeURIComponent(`${ORIGIN}/${FIRM.slug}?q=${QR}`)};end`,
      );
      expect(axeSummary(await axe(page))).toEqual([]);
    });
  });

  test.describe("uygulama içi tarayıcı (iOS)", () => {
    test.use({ userAgent: UA.iphoneInstagram });

    test("Safari'de aç anlatımı ve bağlantıyı kopyala", async ({ page, context }, info) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(`/${FIRM.slug}?q=${QR}`);
      await login(page);
      const card = page.getByRole("region", { name: "Tarayıcıda aç" });
      await expect(card).toContainText("“Safari'de aç”ı seç");
      await card.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
      await expect(card.getByRole("status")).toHaveText(/Bağlantı kopyalandı/);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        `${ORIGIN}/${FIRM.slug}?q=${QR}`,
      );
      expect(axeSummary(await axe(page))).toEqual([]);
      await page.screenshot({ path: info.outputPath("uygulama-ici-ios.png") });
    });
  });
});

test.describe("kurulu uygulama", () => {
  test("ana ekrandan açılış firmanın girişine gelir; 'beni hatırla' ile oturum kalır", async ({ page }) => {
    await standalone(page);
    /** Uygulama kapatılıp ana ekrandan yeniden açılır: sekme deposu (sessionStorage) boş, cihaz deposu kalır. */
    const relaunch = async () => {
      await page.evaluate(() => sessionStorage.clear());
      await page.goto(START);
    };
    await page.goto(START);
    await expect(page.getByText(FIRM.name)).toBeVisible();
    await expect(page).toHaveURL(`${ORIGIN}/${FIRM.slug}`); // token ve işaret adresten silinir

    // "Beni hatırla" kapalı: yeniden açılışta giriş istenir
    await login(page);
    await relaunch();
    await expect(page.getByLabel("Soyad")).toBeVisible();

    // Açık: yeniden açılışta doğrudan menü
    await login(page, { remember: true });
    await relaunch();
    await expect(page.getByRole("heading", { level: 1, name: "Bugün" })).toBeVisible();
    await expect(page).toHaveURL(`${ORIGIN}/${FIRM.slug}/menu`);
  });

  test("QR yenilendiyse cihazdaki yeni token, start_url'deki kurulum token'ını ezmez", async ({
    page,
    mock,
  }) => {
    await page.addInitScript((qr) => localStorage.setItem("cma.qr.aksoy", qr), QR);
    await page.goto(`/${FIRM.slug}?q=kurulumdaki-eski-token&uygulama=1`);
    await expect(page.getByText(FIRM.name)).toBeVisible();
    const tokens = mock.calls.filter((c) => c.fn === "firm_login_info").map((c) => c.args.p_qr_token);
    expect(new Set(tokens)).toEqual(new Set([QR]));
    // QR ya da firma koduyla gelen adres (işaretsiz) ise adresteki token geçerli
    await page.goto(`/${FIRM.slug}?q=yeni-okutulan`);
    await expect(page.getByRole("heading", { name: "Bu QR kodu geçersiz" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("cma.qr.aksoy"))).toBe("yeni-okutulan");
  });
});
