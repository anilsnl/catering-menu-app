import { readFile } from "node:fs/promises";
import { readFirstSheet } from "@cma/excel";
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";

// Günlük mutabakat (#26) ve iki firmalı yetkilinin firma geçişi (#70 kalan kriter).
// "Bugün" 3 Aralık 2026 Perşembe 09:00 (Europe/Istanbul): 1–2 Aralık kapandı, 3 Aralık açık.

const NOW = new Date("2026-12-03T09:00:00+03:00");
const AKSOY = "00000000-0000-0000-0000-00000000f001";
const NOVA = "00000000-0000-0000-0000-00000000f002";
const FIRMS = [
  { id: AKSOY, name: "Aksoy Lojistik" },
  { id: NOVA, name: "Nova Yazılım" },
];

type Row = {
  day: string;
  selected_employees: number;
  is_closed: boolean;
  active_employees: number;
  not_selected: number;
  deadline: string;
};

const row = (day: string, selected: number, closed: boolean, active: number, cutoffUtc = "07:30"): Row => ({
  day,
  selected_employees: selected,
  is_closed: closed,
  active_employees: active,
  not_selected: Math.max(active - selected, 0),
  deadline: `${day}T${cutoffUtc}:00+00:00`,
});

const dow = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Pazar … 6 Cumartesi
const days = (y: number, m: number) =>
  Array.from(
    { length: new Date(Date.UTC(y, m, 0)).getUTCDate() },
    (_, i) => `${y}-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`,
  );

/**
 * RPC'nin döndüğü gibi: yalnızca servis günleri. Kasım'da 20 Kasım (Cuma) takvimde kapalı, 14 Kasım
 * (Cumartesi) açılmış. Aralık'ta ileri günler de döner (4 Aralık'ta önceden seçim var).
 */
const REPORT: Record<string, Record<string, Row[]>> = {
  [AKSOY]: {
    "2026-11-01": days(2026, 11)
      .filter((d) => (dow(d) >= 1 && dow(d) <= 5 && d !== "2026-11-20") || d === "2026-11-14")
      .map((d) => row(d, 150 + (Number(d.slice(8)) % 7), true, 184)),
    "2026-12-01": days(2026, 12)
      .filter((d) => dow(d) >= 1 && dow(d) <= 5)
      .map((d) =>
        d === "2026-12-01"
          ? row(d, 152, true, 184)
          : d === "2026-12-02"
            ? row(d, 160, true, 184)
            : d === "2026-12-03"
              ? row(d, 41, false, 184)
              : row(d, d === "2026-12-04" ? 12 : 0, false, 184),
      ),
  },
  // Nova'nın kendi kapanış saati 11:15
  [NOVA]: {
    "2026-12-01": [
      row("2026-12-01", 40, true, 50, "08:15"),
      row("2026-12-02", 42, true, 50, "08:15"),
      row("2026-12-03", 5, false, 50, "08:15"),
    ],
    "2026-11-01": [row("2026-11-30", 44, true, 50, "08:15")],
  },
};

const TODAY = "2026-12-03";
const nf = new Intl.NumberFormat("tr");
const shown = (firm: string, month: string) => REPORT[firm]![month]!.filter((r) => r.day <= TODAY);
const total = (rows: Row[]) => rows.filter((r) => r.is_closed).reduce((a, r) => a + r.selected_employees, 0);

async function mockReport(
  page: Page,
  opts: { firms?: typeof FIRMS; fail?: { status: number; json: unknown }[] } = {},
) {
  await page.clock.setFixedTime(NOW);
  const calls: { p_firm_id: string; p_month: string }[] = [];
  const failures = [...(opts.fail ?? [])];
  if (opts.firms) {
    const firms = opts.firms;
    await page.route(`${SUPABASE}/rest/v1/firms*`, (route) => route.fulfill({ json: firms }));
  }
  await page.route(`${SUPABASE}/rest/v1/rpc/monthly_reconciliation*`, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fulfill({ status: 405, body: "" });
    const body = req.postDataJSON() as { p_firm_id: string; p_month: string };
    calls.push(body);
    const fail = failures.shift();
    if (fail) return route.fulfill({ status: fail.status, json: fail.json });
    return route.fulfill({ json: REPORT[body.p_firm_id]?.[body.p_month] ?? [] });
  });
  return calls;
}

const main = (page: Page) => page.locator("#icerik");
const totalCard = (page: Page) => page.getByTestId("rec-total");

/** Masaüstünde kenar menü, mobilde menü düğmesiyle açılan alt sayfa. */
async function openNav(page: Page) {
  const isMobile = (page.viewportSize()?.width ?? 1280) <= 720;
  if (isMobile) await page.getByRole("button", { name: "Menü" }).click();
  return isMobile
    ? page.getByRole("dialog").getByRole("navigation", { name: "Ana menü" })
    : page.getByRole("navigation", { name: "Ana menü" }).first();
}

/** Tablo satırı: tarih, (seçim yapan), seçmeyen, teslim edilen, durum. */
async function tableRows(page: Page) {
  return main(page)
    .locator("tbody tr")
    .evaluateAll((trs) => trs.map((tr) => tr.getAttribute("data-day")));
}

test.beforeEach(async ({ page }) => {
  // Testler Türkçe metinlerle yazıldı; tarayıcı dili ne olursa olsun tr
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
});

test("sayılar RPC ile aynı; kapalı gün yok, açılmış hafta sonu var; erişilebilir, yatay kaydırma yok", async ({
  page,
}) => {
  const calls = await mockReport(page);
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-11");
  await expect(page.getByRole("heading", { level: 1, name: "Günlük mutabakat" })).toBeVisible();
  await expect(main(page)).toContainText("Aksoy Lojistik · Seçim yapan = teslim edilen porsiyon");
  await expect(page.getByRole("group", { name: "Ay" })).toContainText("Kasım 2026");

  const rows = shown(AKSOY, "2026-11-01");
  await expect(totalCard(page)).toHaveText(nf.format(total(rows)));
  expect(calls).toEqual([{ p_firm_id: AKSOY, p_month: "2026-11-01" }]);
  await expect(main(page)).toContainText(`${rows.length} kapanmış gün`);
  await expect(main(page)).toContainText("184 aktif çalışan");

  // Tablo: RPC'nin her satırı, yeniden eskiye; kapalı gün (20 Kasım) yok, açılan Cumartesi (14 Kasım) var
  expect(await tableRows(page)).toEqual(rows.map((r) => r.day).reverse());
  const sat = main(page).locator('tr[data-day="2026-11-14"]');
  await expect(sat.getByRole("rowheader")).toHaveText("14 Kasım, Cumartesi");
  const r14 = rows.find((r) => r.day === "2026-11-14")!;
  // Telefonda "Seçim yapan" sütunu gizli (Teslim edilen ile aynı); hücre metinleri DOM'dan
  await expect(sat.locator("td")).toHaveText([
    String(r14.selected_employees),
    String(r14.not_selected),
    `${r14.selected_employees} porsiyon`,
    "Kapandı",
  ]);
  await expect(main(page).locator('tr[data-day="2026-11-20"]')).toHaveCount(0);
  // Toplam satırı
  const foot = main(page).locator("tfoot tr");
  await expect(foot.getByRole("rowheader")).toHaveText("Toplam (kapanan günler)");
  await expect(foot).toContainText(`${nf.format(total(rows))} porsiyon`);

  // Grafik: her gün bir sütun; sütun yüksekliği aktif çalışana (184) oranla görünür (telefonda da)
  const chart = page.getByRole("region", { name: "Günlük porsiyon" });
  await expect(chart.getByRole("listitem")).toHaveCount(rows.length);
  const track = (await chart.locator(".cma-bars__track").first().boundingBox())!;
  const bar = (await chart.locator(".cma-bars__bar").first().boundingBox())!;
  expect(track.height).toBeGreaterThan(80);
  expect(bar.height / track.height).toBeCloseTo(rows[0]!.selected_employees / 184, 1);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("bugün açık gün ayrı gösterilir; toplam yalnızca kapanmış günler; ileri günler yok", async ({
  page,
}) => {
  await mockReport(page);
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat");
  await expect(page.getByRole("group", { name: "Ay" })).toContainText("Aralık 2026");
  await expect(totalCard(page)).toHaveText("312");
  await expect(main(page)).toContainText("2 kapanmış gün");
  await expect(main(page)).toContainText("%85"); // 312 / (312 + 56)
  expect(await tableRows(page)).toEqual(["2026-12-03", "2026-12-02", "2026-12-01"]);
  await expect(main(page).locator('tr[data-day="2026-12-03"]')).toContainText("Açık · 10:30");
  // Bu ay: sonraki ay yok
  await expect(page.getByRole("button", { name: "Sonraki ay" })).toBeDisabled();
  // Ekran okuyucu: sonuç bir kez duyurulur
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Aksoy Lojistik, Aralık 2026: 2 kapanmış gün, toplam 312 porsiyon." }),
  ).toHaveCount(1);

  await page.getByRole("button", { name: "Önceki ay" }).click();
  await expect(page).toHaveURL(/\/mutabakat\?ay=2026-11$/);
  await expect(totalCard(page)).toHaveText(nf.format(total(shown(AKSOY, "2026-11-01"))));
});

test("Excel: günlük satırlar ve toplam; dosyadaki toplam ekrandakiyle aynı", async ({ page }) => {
  await mockReport(page);
  // Uygulamanın verdiği dosya adı. (Chrome, LANG ayarsız ortamda Türkçe karakterli adı "download" diye
  // bildiriyor; bu yüzden ad bağlantının `download` özelliğinden okunur.)
  await page.addInitScript(() => {
    const w = window as unknown as { __downloads: string[] };
    w.__downloads = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.download) w.__downloads.push(this.download);
      return click.call(this);
    };
  });
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-12");
  await expect(totalCard(page)).toHaveText("312");
  const screenTotal = Number((await totalCard(page).textContent())!.replace(/\./g, ""));

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Excel indir" }).click();
  const file = await download;
  expect(await page.evaluate(() => (window as unknown as { __downloads: string[] }).__downloads)).toEqual([
    "Aksoy Lojistik Mutabakat Aralık 2026.xlsx",
  ]);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Excel dosyası indirildi: Aksoy Lojistik Mutabakat Aralık 2026.xlsx" }),
  ).toBeVisible();

  const sheet = await readFirstSheet(new Blob([await readFile((await file.path())!)]));
  expect(sheet[0]).toEqual([
    "Firma",
    "Tarih",
    "Gün",
    "Seçim yapan",
    "Seçmeyen",
    "Teslim edilen porsiyon",
    "Durum",
  ]);
  expect(
    sheet.slice(1, -1).map((r) => [r[0], (r[1] as Date).toISOString().slice(0, 10), r[3], r[6]]),
  ).toEqual([
    ["Aksoy Lojistik", "2026-12-01", 152, "Kapandı"],
    ["Aksoy Lojistik", "2026-12-02", 160, "Kapandı"],
    ["Aksoy Lojistik", "2026-12-03", 41, "Açık (kapanış 10:30)"],
  ]);
  const last = sheet.at(-1)!;
  expect(last).toEqual(["Aksoy Lojistik", "Toplam (kapanan günler)", null, 312, 56, 312, "2 gün"]);
  expect(last[5]).toBe(screenTotal);
});

test("iki firmalı yetkili firma değiştirince rapor seçili firmaya göre değişir; adres korunur (#70)", async ({
  page,
}, info) => {
  const calls = await mockReport(page, { firms: FIRMS });
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-12");
  // Adres gösterilen firmayı söyler; ay korunur
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?ay=2026-12&firma=${AKSOY}$`));
  await expect(totalCard(page)).toHaveText("312");
  await expect(main(page)).toContainText("Aksoy Lojistik");

  const nav = await openNav(page);
  await nav.getByRole("combobox", { name: "Firma" }).selectOption({ label: "Nova Yazılım" });
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?ay=2026-12&firma=${NOVA}$`));
  if ((page.viewportSize()?.width ?? 1280) <= 720) await page.keyboard.press("Escape");

  const nova = shown(NOVA, "2026-12-01");
  await expect(totalCard(page)).toHaveText(String(total(nova)));
  await expect(main(page)).toContainText("Nova Yazılım · Seçim yapan = teslim edilen porsiyon");
  await expect(main(page).locator('tr[data-day="2026-12-03"]')).toContainText("Açık · 11:15");
  expect(await tableRows(page)).toEqual(nova.map((r) => r.day).reverse());
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Nova Yazılım, Aralık 2026: 2 kapanmış gün, toplam 82 porsiyon." }),
  ).toHaveCount(1);
  expect(calls.map((c) => c.p_firm_id)).toEqual([AKSOY, NOVA]);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Ay değişince firma korunur; yenilemede ikisi de kalır
  await page.getByRole("button", { name: "Önceki ay" }).click();
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?ay=2026-11&firma=${NOVA}$`));
  await expect(totalCard(page)).toHaveText("44");
  await page.reload();
  await expect(totalCard(page)).toHaveText("44");
  await expect(main(page)).toContainText("Nova Yazılım");
  expect(calls.at(-1)).toEqual({ p_firm_id: NOVA, p_month: "2026-11-01" });
  await page.screenshot({ path: info.outputPath("iki-firma.png"), fullPage: true, animations: "disabled" });
});

test("catering yöneticisi menüde görmeden firma seçerek her firmanın raporunu açar", async ({ page }) => {
  const calls = await mockReport(page, { firms: FIRMS });
  await signInAs(page, "admin");
  await page.goto(`/mutabakat?ay=2026-12&firma=${NOVA}`);
  await expect(page.getByRole("heading", { level: 1, name: "Günlük mutabakat" })).toBeVisible();
  const firm = main(page).getByRole("combobox", { name: "Firma" });
  await expect(firm).toHaveValue(NOVA);
  await expect(totalCard(page)).toHaveText("82");

  await firm.selectOption({ label: "Aksoy Lojistik" });
  await expect(page).toHaveURL(new RegExp(`/mutabakat\\?ay=2026-12&firma=${AKSOY}$`));
  await expect(totalCard(page)).toHaveText("312");
  expect(calls.map((c) => c.p_firm_id)).toEqual([NOVA, AKSOY]);

  // Bölüm catering menüsünde yok (firma ekranından bağlantıyla gelinir)
  const nav = await openNav(page);
  await expect(nav.getByRole("link", { name: "Günlük mutabakat" })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 1280) <= 720) await page.keyboard.press("Escape");
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("yetkisiz firma ve yükleme hatası anlaşılır gösterilir; tekrar denenir", async ({ page }) => {
  await mockReport(page, {
    fail: [{ status: 500, json: { message: "x" } }],
  });
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-12");
  await expect(page.getByRole("alert")).toHaveText("Rapor yüklenemedi.");
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(totalCard(page)).toHaveText("312");
});

test("sunucu yetkiyi reddederse (42501) tekrar dene sunulmaz", async ({ page }) => {
  await mockReport(page, { fail: [{ status: 403, json: { code: "42501", message: "yetki" } }] });
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-12");
  await expect(page.getByRole("alert")).toHaveText("Bu firmanın mutabakatını görme yetkin yok.");
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toHaveCount(0);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockReport(page);
  await signInAs(page, "yetkili");
  await page.goto("/mutabakat?ay=2026-12");
  await expect(totalCard(page)).toHaveText("312");
  await page.screenshot({ path: info.outputPath("aralik.png"), fullPage: true, animations: "disabled" });
  await page.goto("/mutabakat?ay=2026-11");
  await expect(main(page).locator('tr[data-day="2026-11-14"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("kasim.png"), fullPage: true, animations: "disabled" });
});
