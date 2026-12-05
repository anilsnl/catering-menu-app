import { accentCss } from "@cma/config/color";
import { expect, test } from "@playwright/test";
import { axe, axeSummary as summary } from "./axe.ts";

// Erişilebilirlik kabul kriterleri (#4): axe WCAG 2.1 AA, ≥ 44 px dokunma alanı, görünür odak.

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("axe: WCAG 2.1 AA ihlali yok", async ({ page }) => {
  expect(summary(await axe(page))).toEqual([]);
});

// Gradyan zeminde axe kontrastı hesaplayamaz ("incomplete"). Aynı tarama, gradyanın en koyu ve
// en parlak noktasındaki düz renklerle tekrarlanır; cam katmanları axe alfa ile harmanlar.
for (const [name, bg] of [
  ["siyah", "#000000"],
  ["turuncu ışımanın tepesi", "#291902"],
] as const) {
  test(`kontrast: düz ${name} zeminde 4.5:1`, async ({ page }) => {
    await page.addStyleTag({ content: `body{background:${bg} !important}` });
    expect(summary(await axe(page))).toEqual([]);
  });
}

// Tema tek yerden değişir: farklı tenant vurgu renkleriyle de kontrast korunur.
for (const accent of ["#1E3A8A", "#30D158", "#BF5AF2"]) {
  test(`tema: vurgu ${accent} ile kontrast korunur`, async ({ page }) => {
    await page.addStyleTag({ content: `${accentCss(accent)} body{background:#000 !important}` });
    expect(summary(await axe(page))).toEqual([]);
  });
}

test("dokunma alanı: her etkileşimli öğe en az 44 × 44 px", async ({ page }) => {
  const small = await page.evaluate(() => {
    const sel =
      'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
    return [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => el.closest("[data-a11y-skip]") === null && el.getClientRects().length > 0)
      .map((el) => {
        // Görünmez yerel input'larda tıklanan alan onu saran etikettir
        const host = getComputedStyle(el).opacity === "0" ? (el.closest("label") ?? el) : el;
        const r = host.getBoundingClientRect();
        return {
          what: `${el.tagName.toLowerCase()} ${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30)}`,
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      })
      .filter((x) => x.w < 44 || x.h < 44);
  });
  expect(small).toEqual([]);
});

test("odak: Tab ile gezilen her öğede en az 2 px görünür odak halkası", async ({ page }) => {
  const missing: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const ring = (n: Element | null) => {
        if (!n) return false;
        const s = getComputedStyle(n);
        return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
      };
      // Benzersiz anahtar: belgedeki sıra. Okunur ad: aria-label, etiket ya da metin.
      const id = String([...document.querySelectorAll("*")].indexOf(el));
      const name =
        el.getAttribute("aria-label") ?? (el.closest("label") ?? el).textContent?.trim().slice(0, 40);
      return {
        id,
        name: `${el.tagName.toLowerCase()} ${name}`,
        ok: ring(el) || ring(el.closest("label")) || ring(el.parentElement),
      };
    });
    if (!info) continue;
    if (seen.has(info.id)) break;
    seen.add(info.id);
    if (!info.ok) missing.push(info.name);
  }
  expect(seen.size).toBeGreaterThan(20);
  expect(missing).toEqual([]);
});

test("klavye: segment ok tuşlarıyla değişir, devre dışı seçenek atlanır", async ({ page }) => {
  const group = page.getByRole("group", { name: "Gün" });
  await group.getByRole("radio", { name: "Pzt 7" }).check();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Sal 8" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "Cum 11" })).toBeDisabled();
});

test("klavye: anahtar Space ile değişir", async ({ page }) => {
  const sw = page.getByRole("switch", { name: "Hafta sonu açık" });
  await sw.focus();
  const before = await sw.isChecked();
  await page.keyboard.press("Space");
  await expect(sw).toBeChecked({ checked: !before });
});

test("stepper sınırda durur ve değeri duyurur", async ({ page }) => {
  const group = page.getByRole("group", { name: "Kontenjan" });
  const plus = group.getByRole("button", { name: "Artır" });
  for (let i = 0; i < 5; i++) if (await plus.isEnabled()) await plus.click();
  await expect(plus).toBeDisabled();
  await expect(group.locator("output")).toHaveText("25");
});

test("DigitInput yalnızca 4 rakam kabul eder", async ({ page }) => {
  const input = page.getByLabel("Telefonun son 4 hanesi");
  await input.fill("");
  await input.pressSequentially("1a2-345");
  await expect(input).toHaveValue("1234");
});

test("yan panel: odak içeri girer, Esc kapatır, odak tetikleyiciye döner", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "Paneli aç" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Çalışan ekle" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("yan panel: kapanırken odak bilerek başka yere taşındıysa geri alınmaz (sayfa geçişi)", async ({
  page,
}) => {
  // Mobil menüden bağlantıya basınca panel kapanır ve sayfa duyurucusu odağı yeni başlığa taşır.
  // close olayı bir sonraki görevde gelir; odağı tetikleyiciye geri çekmemeli.
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const dialog = page.getByRole("dialog", { name: "Çalışan ekle" });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    document.querySelector<HTMLDialogElement>("dialog[open]")!.close();
    const h1 = document.querySelector<HTMLElement>("h1")!;
    h1.tabIndex = -1;
    h1.focus();
  });
  await expect(dialog).toBeHidden();
  await expect(page.locator("h1").first()).toBeFocused();
});

test("yan panel: kapanıp hemen yeniden açılırsa gecikmiş close olayı paneli kapatmaz (#97)", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const dialog = page.getByRole("dialog", { name: "Çalışan ekle" });
  await expect(dialog).toBeVisible();
  // Aynı görevde kapat ve yeniden aç (hızlı yeniden seçim); close olayı sonraki görevde gelir.
  await page.evaluate(() => {
    const d = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    d.close();
    d.showModal();
  });
  await page.waitForTimeout(150);
  await expect(dialog).toBeVisible();
});

test("sheet removed by its screen while open is closed through close() and focus returns to the opener (#119)", async ({
  page,
}) => {
  const trigger = page.getByRole("button", { name: "Alt sayfayı aç" });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Mercimek çorbası" });
  await expect(sheet).toBeVisible();
  // Count close() calls from here on (the dev preview runs in StrictMode, which closes and reopens on mount).
  await page.evaluate(() => {
    const close = HTMLDialogElement.prototype.close;
    (window as { closeCalls?: number }).closeCalls = 0;
    HTMLDialogElement.prototype.close = function (...args) {
      (window as { closeCalls?: number }).closeCalls! += 1;
      return close.apply(this, args);
    };
  });
  // "Bunu seç" makes the screen drop the sheet from the tree without calling close() itself.
  await sheet.getByRole("button", { name: "Bunu seç" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => (window as { closeCalls?: number }).closeCalls)).toBe(1);
});

test("opening a panel starts on its first control; the title is focusable from script only (#119)", async ({
  page,
}) => {
  for (const [opener, name] of [
    ["Paneli aç", "Çalışan ekle"],
    ["Alt sayfayı aç", "Mercimek çorbası"],
  ] as const) {
    await page.getByRole("button", { name: opener }).click();
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog.getByRole("button", { name: "Kapat" })).toBeFocused();
    const title = dialog.getByRole("heading", { level: 2, name });
    await expect(title).toHaveAttribute("tabindex", "-1");
    await title.evaluate((el) => el.focus());
    await expect(title).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});

test("an aria-disabled button looks disabled on hover, keeps focus and ignores clicks (#119)", async ({
  page,
}) => {
  const inactive = page.getByRole("button", { name: "Kaydediliyor" });
  const disabled = page.locator(".cma-btn:disabled", { hasText: "Devre dışı" });
  const look = (el: Element) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color, shadow: style.boxShadow };
  };
  await inactive.hover();
  expect(await inactive.evaluate(look)).toEqual(await disabled.evaluate(look));
  await inactive.click({ force: true }); // Playwright treats aria-disabled as not actionable
  await expect(inactive).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(inactive).toHaveAttribute("data-clicks", "0");
});

/** Appends content far taller than the viewport, then scrolls the panel body to its end. */
async function fillAndScrollBody(dialog: import("@playwright/test").Locator) {
  const body = dialog.locator(".cma-panel__body");
  await body.evaluate((el) => {
    const filler = document.createElement("div");
    filler.style.minHeight = "3000px";
    el.append(filler);
    el.scrollTop = el.scrollHeight;
  });
  return body;
}

for (const [variant, opener, action] of [
  ["side panel", "Paneli aç", "Kaydet"],
  ["sheet", "Alt sayfayı aç", "Bunu seç"],
] as const) {
  test(`${variant}: with a long body only the body scrolls; title, close and action stay in view (#120)`, async ({
    page,
  }) => {
    await page.getByRole("button", { name: opener }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const body = await fillAndScrollBody(dialog);
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await dialog.locator(".cma-panel__surface").evaluate((el) => el.scrollTop)).toBe(0);
    await expect(dialog.getByRole("heading", { level: 2 })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "Kapat" })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: action })).toBeInViewport({ ratio: 1 });
  });
}

test("sheet: full width on phones; at most 640 px and centred on larger screens (#120)", async ({ page }) => {
  await page.getByRole("button", { name: "Alt sayfayı aç" }).click();
  const surface = page.getByRole("dialog").locator(".cma-panel__surface");
  const box = (await surface.boundingBox())!;
  const width = page.viewportSize()!.width;
  if (width <= 720) {
    expect(box.width).toBe(width);
  } else {
    expect(box.width).toBeLessThanOrEqual(640);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
  }
});

test("sheet footer keeps its action clear of the home indicator (bottom safe area) (#120)", async ({
  page,
}) => {
  // Emulates an iPhone home indicator inset; env(safe-area-inset-bottom) is 0 in a desktop browser.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await page.getByRole("button", { name: "Alt sayfayı aç" }).click();
  const footer = page.getByRole("dialog").locator(".cma-panel__footer");
  expect(await footer.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))).toBe(34);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  expect(await footer.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))).toBe(20);
});

test("a long body with nothing focusable in it can be scrolled from the keyboard (#120)", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Uzun metin" }).click();
  const dialog = page.getByRole("dialog", { name: "Ana ekrana ekle" });
  await expect(dialog).toBeVisible();
  const body = dialog.locator(".cma-panel__body");
  expect(summary(await axe(page))).toEqual([]);
  // From the close button, Tab reaches the body; arrow keys then scroll it.
  await dialog.getByRole("button", { name: "Kapat" }).focus();
  await page.keyboard.press("Tab");
  await expect(body).toBeFocused();
  // Screen readers announce it as the panel's scrollable content, not as an unnamed group of text.
  await expect(body).toHaveRole("region");
  await expect(body).toHaveAccessibleName("Ana ekrana ekle");
  expect(await body.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
  await page.keyboard.press("PageDown");
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test("a body that fits or has focusable content is not an extra Tab stop (#120)", async ({ page }) => {
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const body = page.getByRole("dialog").locator(".cma-panel__body");
  await expect(body).not.toHaveAttribute("tabindex");
  await fillAndScrollBody(page.getByRole("dialog"));
  await expect(body).not.toHaveAttribute("tabindex");
  await expect(body).not.toHaveAttribute("role");
});

// The side panel's height is fixed, so content changes do not resize its body: only the DOM and image-load
// observers can notice them.
test("the body's Tab stop follows content added or removed after opening (#120)", async ({ page }) => {
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const body = page.getByRole("dialog").locator(".cma-panel__body");
  await body.evaluate((el) => {
    const p = document.createElement("p");
    p.textContent = "Kısa metin";
    el.replaceChildren(p);
  });
  await expect(body).not.toHaveAttribute("tabindex");
  // Long text appears: the body now scrolls with nothing focusable in it.
  await body.evaluate((el) => {
    const long = document.createElement("div");
    long.style.minHeight = "3000px";
    el.append(long);
  });
  await expect(body).toHaveAttribute("tabindex", "0");
  // A focusable control appears inside: the body is no longer a Tab stop of its own.
  await body.evaluate((el) => {
    const link = document.createElement("a");
    link.href = "#";
    link.textContent = "Bağlantı";
    el.prepend(link);
  });
  await expect(body).not.toHaveAttribute("tabindex");
});

test("the body becomes a Tab stop when an image inside it loads and makes it scroll (#120)", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const body = page.getByRole("dialog").locator(".cma-panel__body");
  await body.evaluate((el) => {
    const img = document.createElement("img");
    img.alt = "";
    el.replaceChildren(img);
  });
  await expect(body).not.toHaveAttribute("tabindex");
  // Setting `src` is not a DOM change the observer watches; only the load event reports the new height.
  await body.evaluate((el) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="3000"></svg>';
    el.querySelector("img")!.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  });
  await expect(body).toHaveAttribute("tabindex", "0");
});

test("sheets keep clear of the side and bottom safe areas, also without a footer (#120)", async ({
  page,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 47, right: 47, bottom: 21 } });
  await page.getByRole("button", { name: "Uzun metin" }).click();
  const dialog = page.getByRole("dialog", { name: "Ana ekrana ekle" });
  const padding = (selector: string) =>
    dialog.locator(selector).evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.paddingLeft, style.paddingRight, style.paddingBottom].map(parseFloat);
    });
  // No footer: the body is last and keeps its end above the home indicator.
  expect(await padding(".cma-panel__body")).toEqual([47, 47, 21]);
  expect((await padding(".cma-panel__header")).slice(0, 2)).toEqual([47, 47]);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  expect(await padding(".cma-panel__body")).toEqual([20, 20, 20]);
});

test("side panel keeps clear of the top, right and bottom safe areas (#120)", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, right: 47, bottom: 34 } });
  await page.getByRole("button", { name: "Paneli aç" }).click();
  const padding = await page.getByRole("dialog").evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat);
  });
  expect(padding).toEqual([59, 47, 34, 12]);
});

test("an open panel stays above the on-screen keyboard (visual viewport) (#120)", async ({ page }) => {
  await page.getByRole("button", { name: "Alt sayfayı aç" }).click();
  const dialog = page.getByRole("dialog");
  const choose = dialog.getByRole("button", { name: "Bunu seç" });
  await expect(choose).toBeInViewport({ ratio: 1 });
  // Simulates iOS Safari with the keyboard up: the layout viewport keeps its height, the visual viewport shrinks
  // by 300 px (a desktop browser has no on-screen keyboard).
  const keyboard = 300;
  await page.evaluate((k) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, value: window.innerHeight - k });
    viewport.dispatchEvent(new Event("resize"));
  }, keyboard);
  const visibleBottom = (await page.evaluate(() => window.innerHeight)) - keyboard;
  await expect
    .poll(
      async () =>
        (await dialog.locator(".cma-panel__surface").boundingBox())!.y +
        (await dialog.locator(".cma-panel__surface").boundingBox())!.height,
    )
    .toBeLessThanOrEqual(visibleBottom + 1);
  const button = (await choose.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(visibleBottom);
  // Keyboard down again: the sheet returns to the bottom edge.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    delete (viewport as { height?: number }).height;
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(dialog).toHaveCSS("margin-bottom", "0px");
});

test("ekran görüntüleri (gözle kontrol için): varsayılan, başka tema, açık panel", async ({ page }, info) => {
  await page.screenshot({ path: info.outputPath("onizleme.png"), fullPage: true });
  await page.getByRole("radio", { name: "Lacivert" }).check();
  await page.screenshot({ path: info.outputPath("tema-lacivert.png"), fullPage: true });
  await page.getByRole("button", { name: "Paneli aç" }).click();
  await page.screenshot({ path: info.outputPath("panel.png") });
});
