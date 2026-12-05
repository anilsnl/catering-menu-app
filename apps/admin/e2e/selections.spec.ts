// #18 Günlük seçimler, #41 kutu etiketleri. Supabase bu dosyadaki bellek içi taklitle (REST + RPC)
// karşılanır; RPC'lerin asıl davranışı pgTAP'ta: supabase/tests/database/print.test.sql.
import { readFileSync, writeFileSync } from "node:fs";
import { readFirstSheet } from "@cma/excel";
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page, Route } from "@playwright/test";
import { addDays, todayIn } from "../src/features/selections/day.ts";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";

// Linux'ta yerel ayar yoksa (LANG boş, C) Chrome Türkçe karakterli indirme adını "download"a çevirir;
// kullanıcı makinelerinde ve CI'da (C.UTF-8) ad korunur. Testin ortamdan bağımsız olması için.
test.use({ launchOptions: { env: { ...process.env, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" } } });

const TZ = "Europe/Istanbul";
const TODAY = todayIn(TZ);
const YESTERDAY = addDays(TODAY, -1);
const HOUR = 3_600_000;

const CATS = [
  { id: 1, key: "soup", name_i18n: { tr: "Çorba", en: "Soup" }, sort: 1 },
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek", en: "Main course" }, sort: 2 },
  { id: 3, key: "side", name_i18n: { tr: "Yardımcı", en: "Side" }, sort: 3 },
  { id: 4, key: "dessert", name_i18n: { tr: "Tatlı / meyve", en: "Dessert / fruit" }, sort: 4 },
];
const uuid = (p: string, n: number) =>
  `00000000-0000-0000-0000-${p}${String(n).padStart(12 - p.length, "0")}`;
type Dish = {
  id: string;
  category_id: number;
  name_i18n: Record<string, string>;
  image_path: null;
  allergens: string[];
};
const dish = (n: number, cat: number, tr: string, allergens: string[] = []): Dish => ({
  id: uuid("d", n),
  category_id: cat,
  name_i18n: { tr },
  image_path: null,
  allergens,
});
const D = {
  tarhana: dish(1, 1, "Tarhana", ["gluten", "milk"]),
  sebze: dish(2, 1, "Sebze çorbası", ["celery"]),
  hunkar: dish(3, 2, "Hünkâr beğendi", ["milk", "gluten"]),
  levrek: dish(4, 2, "Fırında levrek", ["fish"]),
  incik: dish(5, 2, "Kuzu incik, patlıcan beğendi yatağında"),
  pilav: dish(6, 3, "Pirinç pilavı", ["milk"]),
  salata: dish(7, 3, "Mevsim salata", ["mustard"]),
  kazandibi: dish(8, 4, "Kazandibi", ["milk", "gluten"]),
  meyve: dish(9, 4, "Mevsim meyvesi"),
};
const DISHES = Object.values(D);

type Firm = {
  id: string;
  name: string;
  slug: string;
  delivery_time: string | null;
  deadline: string;
  active: number;
};
type Employee = { id: string; firm_id: string; first_name: string; last_name: string };
type Selection = { employee_id: string; firm_id: string; day: string; category_id: number; dish_id: string };

const SURNAMES = [
  "Acar",
  "Altun",
  "Bozkurt",
  "Çelik",
  "Demir",
  "Erdoğan",
  "Güler",
  "Işık",
  "İnce",
  "Kaya",
  "Keskin",
  "Korkmaz",
  "Öztürk",
  "Polat",
  "Sezer",
  "Şahin",
  "Taş",
  "Tuna",
  "Uçar",
  "Ünal",
  "Yıldız",
  "Zengin",
];
const FIRST = [
  "Selin",
  "Burak",
  "Cem",
  "Ceren",
  "Barış",
  "Elif",
  "Hakan",
  "Fatma",
  "Merve",
  "Zeynep",
  "Murat",
];

/** Bellek içi Supabase: yalnızca bu ekranın kullandığı tablolar ve RPC'ler. */
class Db {
  firms: Firm[] = [];
  employees: Employee[] = [];
  selections: Selection[] = [];
  rpc: { name: string; body: Record<string, unknown> }[] = [];
  private seq = 0;

  firm(name: string, delivery: string | null, closesInHours: number, active: number) {
    const f = {
      id: uuid("f", this.firms.length + 1),
      name,
      slug: name.toLowerCase().split(" ")[0]!,
      delivery_time: delivery,
      deadline: new Date(Date.now() + closesInHours * HOUR).toISOString(),
      active,
    };
    this.firms.push(f);
    return f;
  }

  /** `n` kişi, her biri dört kategoride sırayla dönen yemekler (bazı kişilerde tatlı yok). */
  people(f: Firm, n: number, day = TODAY, extra: Partial<Employee>[] = []) {
    const menu = [
      [D.tarhana, D.sebze],
      [D.hunkar, D.levrek, D.incik],
      [D.pilav, D.salata],
      [D.kazandibi, D.meyve],
    ];
    for (let i = 0; i < n; i++) {
      const e = {
        id: uuid("e", ++this.seq),
        firm_id: f.id,
        first_name: FIRST[i % FIRST.length]!,
        last_name: SURNAMES[(i + this.seq) % SURNAMES.length]!,
        ...extra[i],
      };
      this.employees.push(e);
      menu.forEach((opts, c) => {
        if (c === 3 && i % 5 === 4) return; // tatlı seçmemiş
        const d = opts[(i + c) % opts.length]!;
        this.selections.push({
          employee_id: e.id,
          firm_id: f.id,
          day,
          category_id: d.category_id,
          dish_id: d.id,
        });
      });
    }
  }

  on = (day: string) => this.selections.filter((s) => s.day === day);
  closed = (f: Firm) => Date.now() >= Date.parse(f.deadline);
  ordered = () =>
    [...this.firms].sort((a, b) =>
      a.delivery_time === b.delivery_time
        ? a.name.localeCompare(b.name, "tr")
        : a.delivery_time === null
          ? 1
          : b.delivery_time === null
            ? -1
            : a.delivery_time < b.delivery_time
              ? -1
              : 1,
    );
  boxes = (f: Firm, day: string) =>
    new Set(
      this.on(day)
        .filter((s) => s.firm_id === f.id)
        .map((s) => s.employee_id),
    ).size;

  dailyPortions(day: string) {
    const m = new Map<string, { category_id: number; dish_id: string; portions: number }>();
    for (const s of this.on(day)) {
      const k = `${s.category_id}|${s.dish_id}`;
      const r = m.get(k) ?? { category_id: s.category_id, dish_id: s.dish_id, portions: 0 };
      r.portions++;
      m.set(k, r);
    }
    return [...m.values()].sort((a, b) => a.category_id - b.category_id || b.portions - a.portions);
  }
  participation(day: string) {
    return [...this.firms]
      .sort((a, b) => a.name.localeCompare(b.name, "tr"))
      .map((f) => ({
        firm_id: f.id,
        selected_employees: this.boxes(f, day),
        active_employees: f.active,
        deadline: f.deadline,
      }));
  }
  printFirms(day: string) {
    return this.ordered().map((f, i) => ({
      delivery_order: i + 1,
      firm_id: f.id,
      name: f.name,
      slug: f.slug,
      delivery_time: f.delivery_time,
      deadline: f.deadline,
      is_closed: this.closed(f),
      boxes: this.boxes(f, day),
      active_employees: f.active,
    }));
  }
  inScope = (ids: string[] | undefined) => (s: { firm_id: string }) => !ids || ids.includes(s.firm_id);
  printPortions(day: string, ids?: string[]) {
    const m = new Map<string, Record<string, unknown> & { portions: number }>();
    for (const s of this.on(day).filter(this.inScope(ids))) {
      const d = DISHES.find((x) => x.id === s.dish_id)!;
      const c = CATS.find((x) => x.id === s.category_id)!;
      const k = `${s.dish_id}|${s.firm_id}`;
      const r = m.get(k) ?? {
        category_id: c.id,
        category_key: c.key,
        category_sort: c.sort,
        dish_id: d.id,
        dish_name_i18n: d.name_i18n,
        allergens: d.allergens,
        firm_id: s.firm_id,
        portions: 0,
      };
      r.portions++;
      m.set(k, r);
    }
    return [...m.values()];
  }
  printSelections(day: string, ids?: string[]) {
    const firms = this.printFirms(day).filter(this.inScope(ids));
    return firms.flatMap((f) => {
      const people = this.employees
        .filter((e) => e.firm_id === f.firm_id && this.on(day).some((s) => s.employee_id === e.id))
        .sort(
          (a, b) =>
            a.last_name.localeCompare(b.last_name, "tr") || a.first_name.localeCompare(b.first_name, "tr"),
        );
      return people.map((e, i) => ({
        delivery_order: f.delivery_order,
        firm_id: f.firm_id,
        firm_name: f.name,
        firm_seq: i + 1,
        firm_total: people.length,
        employee_id: e.id,
        last_name: e.last_name,
        first_name: e.first_name,
        picks: Object.fromEntries(
          this.on(day)
            .filter((s) => s.employee_id === e.id)
            .map((s) => {
              const d = DISHES.find((x) => x.id === s.dish_id)!;
              return [
                CATS.find((c) => c.id === s.category_id)!.key,
                { dish_id: d.id, name_i18n: d.name_i18n },
              ];
            }),
        ),
      }));
    });
  }

  async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice("/rest/v1/".length);
    const method = req.method();
    const ok = (data: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
    if (method === "POST" && path.startsWith("rpc/")) {
      const name = path.slice(4);
      const body = req.postDataJSON() as { p_day: string; p_firm_ids?: string[] };
      this.rpc.push({ name, body });
      switch (name) {
        case "daily_portions":
          return ok(this.dailyPortions(body.p_day));
        case "firm_participation":
          return ok(this.participation(body.p_day));
        case "print_firms":
          return ok(this.printFirms(body.p_day));
        case "print_portions":
          return ok(this.printPortions(body.p_day, body.p_firm_ids));
        case "print_selections":
          return ok(this.printSelections(body.p_day, body.p_firm_ids));
      }
    }
    if (method === "GET") {
      switch (path) {
        case "categories":
          return ok(CATS);
        case "firms":
          // Yalnızca bu ekranın sorgusu; oturumun firma sorgusu ortak taklide düşer
          if (!url.searchParams.get("select")?.includes("delivery_time")) break;
          return ok(this.firms.map((f) => ({ id: f.id, name: f.name, delivery_time: f.delivery_time })));
        case "dishes": {
          const ids = (url.searchParams.get("id") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
          return ok(DISHES.filter((d) => ids.includes(d.id)));
        }
      }
    }
    return route.fallback();
  }
}

/** Aksoy (kapandı, 21 kişi), Bereket (açık, 8 kişi), Kuzey (kapandı, seçim yok). */
function standard(db: Db) {
  const aksoy = db.firm("Aksoy Lojistik", "12:00:00", -2, 24);
  const bereket = db.firm("Bereket Tekstil", "15:00:00", 3, 10);
  db.firm("Kuzey Mimarlık", null, -1, 5);
  db.people(aksoy, 21, TODAY, [{ last_name: "Karahasanoğlu", first_name: "Ayşe Nur" }]);
  db.people(bereket, 8);
  db.people(bereket, 2, YESTERDAY);
  return { aksoy, bereket };
}

async function setup(page: Page, prepare: (db: Db) => void = standard, who: "admin" | "yetkili" = "admin") {
  const db = new Db();
  prepare(db);
  await page.route(`${SUPABASE}/rest/v1/**`, (route) => db.handle(route));
  await page.addInitScript(() => {
    localStorage.setItem("cma.locale", "tr");
    // Yazdırma penceresi testte açılmaz; çağrı sayılır
    const w = window as unknown as { __prints: number; print: () => void };
    w.__prints = 0;
    w.print = () => {
      w.__prints++;
    };
  });
  await signInAs(page, who);
  return db;
}

/** PDF'teki sayfa sayısı ve ilk sayfanın boyutu (pt). */
function pdfInfo(buf: Buffer) {
  const s = buf.toString("latin1");
  const pages = (s.match(/\/Type\s*\/Page(?![a-z])/g) ?? []).length;
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s);
  return { pages, width: Number(box?.[1]), height: Number(box?.[2]) };
}
const A4 = { width: 595.28, height: 841.89 };

const summaryUrl = `/gunluk-secimler?gun=${TODAY}`;
const outputsUrl = `/gunluk-secimler/ciktilar?gun=${TODAY}`;

test("özet: sayılar daily_portions / firm_participation dönüşüyle birebir; firma ve liste kesinleşmesi", async ({
  page,
}) => {
  const db = await setup(page);
  await page.goto(summaryUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Günlük Seçimler" })).toBeVisible();

  const portions = db.dailyPortions(TODAY);
  const part = db.participation(TODAY);
  const delivered = part.reduce((n, p) => n + p.selected_employees, 0);
  const active = part.reduce((n, p) => n + p.active_employees, 0);
  await expect(page.locator('[data-stat="delivered"]')).toHaveText(String(delivered));
  await expect(page.locator('[data-stat="not-selected"]')).toHaveText(String(active - delivered));
  for (const p of portions) {
    await expect(page.locator(`[data-dish="${p.dish_id}"] [data-portions]`)).toHaveText(String(p.portions));
  }
  await expect(page.locator("[data-dish]")).toHaveCount(portions.length);
  for (const p of part) {
    await expect(page.locator(`[data-firm="${p.firm_id}"] [data-ratio]`)).toHaveText(
      `${p.selected_employees} / ${p.active_employees}`,
    );
  }
  // RPC'ler seçili günle çağrıldı
  expect(db.rpc.filter((r) => r.name === "daily_portions").map((r) => r.body.p_day)).toContain(TODAY);

  // Firma sırası teslim saatine göre; her firma kendi kapanışında kesinleşir
  const firms = page.getByRole("region", { name: "Firma bazında" }).getByRole("listitem");
  await expect(firms).toHaveCount(3);
  await expect(firms.nth(0)).toContainText("Aksoy Lojistik");
  await expect(firms.nth(0)).toContainText("Kesinleşti");
  await expect(firms.nth(1)).toContainText("Bereket Tekstil");
  await expect(firms.nth(1)).toContainText("Açık");
  // Bir firma açıkken liste kesinleşmedi
  const dishes = page.getByRole("region", { name: "Yemek bazında porsiyon" });
  await expect(dishes.getByText("Kesinleşmedi")).toBeVisible();
  await expect(page.locator('[data-stat="closing"]')).toHaveText("2 / 3 firma");
});

test("özet: tüm firmalar kapanınca liste 'Kesinleşti'; boş gün ve gün değişimi", async ({ page }) => {
  const db = await setup(page, (db) => {
    standard(db);
    db.firms[1]!.deadline = new Date(Date.now() - HOUR).toISOString();
  });
  await page.goto(summaryUrl);
  const dishes = page.getByRole("region", { name: "Yemek bazında porsiyon" });
  await expect(dishes.getByText("Kesinleşti")).toBeVisible();
  await expect(page.locator('[data-stat="closing"]')).toHaveText("Kesinleşti");
  await expect(page.getByText("Kesinleşmedi")).toHaveCount(0);

  await page.getByRole("button", { name: "Önceki gün" }).click();
  await expect(page).toHaveURL(new RegExp(`gun=${YESTERDAY}`));
  await expect(page.locator('[data-stat="delivered"]')).toHaveText("2");
  expect(db.rpc.some((r) => r.name === "firm_participation" && r.body.p_day === YESTERDAY)).toBe(true);
  await expect(page.getByText("Dün", { exact: true })).toBeVisible();

  await page.getByLabel("Tarih seç").fill(addDays(TODAY, 3));
  await expect(page.getByText("Bu gün için henüz seçim yok.")).toBeVisible();
  await page.getByRole("button", { name: "Bugüne dön" }).click();
  await expect(page).toHaveURL(new RegExp(`gun=${TODAY}`));
});

test("özet: kesinleşmemiş gün 30 sn'de bir sessizce yenilenir", async ({ page }) => {
  const db = await setup(page);
  await page.clock.install();
  await page.goto(summaryUrl);
  await expect(page.locator('[data-stat="delivered"]')).toHaveText("29");
  const before = db.rpc.filter((r) => r.name === "daily_portions").length;
  db.people(db.firms[1]!, 1);
  await page.clock.fastForward(31_000);
  await expect(page.locator('[data-stat="delivered"]')).toHaveText("30");
  expect(db.rpc.filter((r) => r.name === "daily_portions").length).toBeGreaterThan(before);
});

test("Excel: mutfak listesi ve firma × yemek; Türkçe karakterler bozulmaz", async ({ page }, info) => {
  await setup(page);
  await page.goto(summaryUrl);
  await expect(page.locator("[data-dish]").first()).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Mutfak listesi (Excel)" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`Mutfak listesi ${TODAY}.xlsx`);
  const file = info.outputPath("mutfak-listesi.xlsx");
  await download.saveAs(file);
  const rows = await readFirstSheet(new Blob([readFileSync(file)]));
  expect(rows[0]).toEqual(["Kategori", "Yemek", "Adet"]);
  const names = rows.slice(1).map((r) => r[1]);
  expect(names).toEqual(
    expect.arrayContaining(["Hünkâr beğendi", "Sebze çorbası", "Fırında levrek", "Pirinç pilavı"]),
  );
  expect(rows.slice(1).every((r) => typeof r[2] === "number")).toBe(true);
  expect(rows.find((r) => r[1] === "Hünkâr beğendi")?.[0]).toBe("Ana yemek");
});

test("çıktılar: varsayılan kapsam 'Kapananlar'; açık firma kapsama girince 'kesinleşmedi' uyarısı", async ({
  page,
}) => {
  const db = await setup(page);
  await page.goto(outputsUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Günlük Seçimler · Çıktılar" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Çıktılar" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("radio", { name: "Kapananlar" })).toBeChecked();
  await expect(page.getByText("Çıktıya giren: kapananlar · 1 firma · 21 kutu")).toBeVisible();
  await expect(page.locator('[data-warning="not-final"]')).toHaveCount(0);
  await expect(page.locator('[data-pages="labels"]')).toContainText("2");
  await expect(page.locator('[data-pages="kitchen"]')).toContainText("2");
  await expect(page.getByText("21 kutu + 1 firma ayırıcısı = 22 etiket")).toBeVisible();
  // Firma kapsülleri kapanış durumunu söyler
  await expect(
    page.getByRole("button", { name: /^Bereket Tekstil 8 kutu açık · \d\d:\d\d$/ }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: /^Aksoy Lojistik 21 kutu kapandı \d\d:\d\d$/ }),
  ).toHaveAttribute("aria-pressed", "true");

  // Adres güncellemesi geçiş (transition) içinde uygulanır; seçim bir an sonra görünür
  await page.getByRole("radio", { name: "Tümü" }).click();
  await expect(page.getByRole("radio", { name: "Tümü" })).toBeChecked();
  await expect(page).toHaveURL(/kapsam=tumu/);
  await expect(page.getByText("Çıktıya giren: tüm firmalar · 2 firma · 29 kutu")).toBeVisible();
  await expect(page.locator('[data-warning="not-final"]')).toContainText("Kesinleşmedi");
  await expect(page.locator('[data-warning="not-final"]')).toContainText("Bereket Tekstil");
  await expect(page.getByRole("button", { name: "Yine de yazdır" })).toHaveCount(2);

  // Firma seçimi: tek firmaya indir
  await page.getByRole("button", { name: /^Aksoy Lojistik 21 kutu/ }).click();
  await expect(page).toHaveURL(/kapsam=secili&firma=/);
  await expect(page.getByText("Çıktıya giren: seçili firmalar · 1 firma · 8 kutu")).toBeVisible();

  // Excel: kapsamdaki firmalar için çağrı
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Excel indir" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`Mutfak dökümü ${TODAY}.xlsx`);
  const call = db.rpc.filter((r) => r.name === "print_selections").at(-1)!;
  expect(call.body).toEqual({ p_day: TODAY, p_firm_ids: [db.firms[1]!.id, db.firms[2]!.id] });
});

test("kutu etiketleri: 21 kişi = 2 A4 sayfa; ızgara 105×29,7 mm kâğıda tam oturur, taşma yok", async ({
  page,
}, info) => {
  const db = await setup(page);
  await page.goto(`/gunluk-secimler/ciktilar/etiket?gun=${TODAY}`);
  await expect(page.locator(".sel-sheet")).toHaveCount(2);
  // Kapsam: kapanan firmalar → yalnızca kapanan firmaların kimlikleri gider
  const call = db.rpc.find((r) => r.name === "print_selections")!;
  expect(call.body.p_firm_ids).toEqual([db.firms[0]!.id, db.firms[2]!.id]);
  // Etiket sayısı = seçim yapan kişi + ayırıcı
  await expect(page.locator('[data-kind="label"]')).toHaveCount(21);
  await expect(page.locator('[data-kind="separator"]')).toHaveCount(1);
  // Alerjen basılmaz; uzun ad baş harfe iner
  await expect(page.locator(".sel-labels")).not.toContainText("Alerjen");
  await expect(page.locator('[data-kind="label"]').filter({ hasText: "KARAHASANOĞLU A. N." })).toHaveCount(1);

  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  writeFileSync(info.outputPath("etiketler.pdf"), pdf);
  const meta = pdfInfo(pdf);
  expect(meta.pages).toBe(2);
  expect(meta.width).toBeCloseTo(A4.width, 0);
  expect(meta.height).toBeCloseTo(A4.height, 0);

  await page.emulateMedia({ media: "print" });
  // Kabuk basılmaz
  await expect(page.locator(".admin-sidebar")).toBeHidden();
  await expect(page.getByRole("button", { name: "Yazdır / PDF" })).toBeHidden();
  const geo = await page.evaluate(() => {
    const mm = 96 / 25.4;
    const sheet = document.querySelector(".sel-sheet")!.getBoundingClientRect();
    const cells = [...document.querySelectorAll(".sel-sheet:first-child > .sel-label")].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        x: (r.left - sheet.left) / mm,
        y: (r.top - sheet.top) / mm,
        w: r.width / mm,
        h: r.height / mm,
      };
    });
    // Her etiketin içeriği hücrenin güvenli alanında; metin taşmıyor
    const overflow = [...document.querySelectorAll(".sel-label__in")].filter((el) => {
      const inner = el as HTMLElement;
      const cell = inner.parentElement!.getBoundingClientRect();
      const r = inner.getBoundingClientRect();
      const fits =
        r.left >= cell.left &&
        r.right <= cell.right + 0.5 &&
        r.top >= cell.top &&
        r.bottom <= cell.bottom + 0.5;
      return (
        !fits || inner.scrollHeight > inner.clientHeight + 1 || inner.scrollWidth > inner.clientWidth + 1
      );
    }).length;
    const names = [...document.querySelectorAll(".sel-label__name, .sel-label__dish")].filter(
      (el) => getComputedStyle(el).textOverflow !== "ellipsis" || getComputedStyle(el).overflow !== "hidden",
    ).length;
    return { sheet: { w: sheet.width / mm, h: sheet.height / mm }, cells, overflow, names };
  });
  expect(geo.sheet.w).toBeCloseTo(210, 1);
  expect(geo.sheet.h).toBeCloseTo(297, 1);
  expect(geo.cells).toHaveLength(20);
  geo.cells.forEach((c, i) => {
    expect(c.w).toBeCloseTo(105, 1);
    expect(c.h).toBeCloseTo(29.7, 1);
    expect(c.x).toBeCloseTo((i % 2) * 105, 1);
    expect(c.y).toBeCloseTo(Math.floor(i / 2) * 29.7, 1);
  });
  expect(geo.overflow).toBe(0);
  expect(geo.names).toBe(0);
});

test("kutu etiketleri: başlangıç 7 seçilince ilk 6 hücre boş kalır; basım sonrası kalınan yer önerilir", async ({
  page,
}) => {
  await setup(page);
  await page.goto(outputsUrl);
  const stepper = page.getByRole("group", { name: "Başlangıç konumu" });
  for (let i = 0; i < 6; i++) await stepper.getByRole("button", { name: "Başlangıcı bir ileri al" }).click();
  await expect(stepper.locator("output")).toHaveText("7. etiket · 4. satır, sol");
  await expect(page.getByText("ilk sayfada 6 etiket kullanılmış")).toBeVisible();

  await page.getByRole("button", { name: "Yazdır", exact: true }).nth(1).click();
  await expect(page).toHaveURL(/ciktilar\/etiket\?.*baslangic=7/);
  const cells = page.locator(".sel-sheet").first().locator(":scope > .sel-label");
  await expect(cells.first()).toHaveAttribute("data-kind", "used");
  for (let i = 0; i < 6; i++) await expect(cells.nth(i)).toHaveAttribute("data-kind", "used");
  await expect(cells.nth(6)).toHaveAttribute("data-kind", "separator");
  // "Yazdır" önizlemeyi açar ve yazdırma penceresini bir kez çağırır
  await expect.poll(() => page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);
  await expect(page).not.toHaveURL(/yazdir=1/);
  // 6 kullanılmış + 1 ayırıcı + 21 etiket = 28 → sonraki basım 9. etiketten
  await expect(page.getByText(/2 sayfa · 21 kutu \+ 1 ayırıcı/)).toBeVisible();

  await page.getByRole("link", { name: "Çıktılara dön" }).click();
  await expect(page.getByText("Önceki basımın kaldığı yer: 9. etiket (bu tarayıcıda).")).toBeVisible();
  await expect(page.getByRole("group", { name: "Başlangıç konumu" }).locator("output")).toHaveText(
    "9. etiket · 5. satır, sol",
  );
});

test("mutfak dökümü: A4, 21 kişi = 2 sayfa; alerjenler yemek adının altında; kapsam dışı açık firma notu", async ({
  page,
}, info) => {
  const db = await setup(page);
  await page.goto(`/gunluk-secimler/ciktilar/dokum?gun=${TODAY}`);
  const doc = page.locator(".sel-kdoc");
  await expect(doc.locator("[data-total]")).toHaveText("21");
  // Matris: print_portions dönüşüyle aynı
  const rows = db.printPortions(TODAY, [db.firms[0]!.id]);
  const hunkar = rows.filter((r) => r.dish_id === D.hunkar.id).reduce((n, r) => n + r.portions, 0);
  await expect(doc.locator(`[data-dish="${D.hunkar.id}"] .sel-k-dish__total`)).toHaveText(String(hunkar));
  await expect(doc.locator(`[data-dish="${D.hunkar.id}"]`)).toContainText("Alerjen: süt, gluten");
  await expect(doc.locator(`[data-dish="${D.meyve.id}"]`)).toContainText("Alerjen yok");
  await expect(doc).toContainText("Bereket Tekstil henüz kapanmadı");
  await expect(doc.locator('[data-warning="not-final"]')).toHaveCount(0);
  // Paketleme: firma adı ve sütun başlıkları thead'de (sayfa bölününce tekrar basılır)
  const pack = doc.locator(`table.sel-pack[data-firm="${db.firms[0]!.id}"]`);
  await expect(pack.locator("thead")).toContainText("Aksoy Lojistik");
  await expect(pack.locator("thead")).toContainText("Soyad Ad");
  await expect(pack.locator("tbody tr")).toHaveCount(21);

  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  writeFileSync(info.outputPath("mutfak-dokumu.pdf"), pdf);
  const meta = pdfInfo(pdf);
  expect(meta.pages).toBe(2);
  expect(meta.width).toBeCloseTo(A4.width, 0);
  expect(meta.height).toBeCloseTo(A4.height, 0);

  await page.emulateMedia({ media: "print" });
  expect(
    await page
      .locator(".sel-pack thead")
      .first()
      .evaluate((el) => getComputedStyle(el).display),
  ).toBe("table-header-group");
  // Sayfa kenarları beyaz: koyu tema tuvali basılmaz; kapsamda kutusu olmayan firma sütun olmaz
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(
    "rgb(255, 255, 255)",
  );
  await expect(doc.locator(".sel-k-matrix thead")).not.toContainText("Kuzey Mimarlık");
  // Alerjen anahtarı kapatılınca dökümden çıkar
  await page.emulateMedia({ media: "screen" });
  await page.goto(`/gunluk-secimler/ciktilar/dokum?gun=${TODAY}&alerjen=0`);
  await expect(page.locator(".sel-kdoc [data-total]")).toHaveText("21");
  await expect(page.locator(".sel-kdoc")).not.toContainText("Alerjen");
});

test("mutfak dökümü: açık firma kapsamdayken çıktıda 'kesinleşmedi' uyarısı; uzun liste sayfalara bölünür", async ({
  page,
}, info) => {
  await setup(page, (db) => {
    standard(db);
    db.people(db.firms[1]!, 70);
  });
  await page.goto(`/gunluk-secimler/ciktilar/dokum?gun=${TODAY}&kapsam=tumu`);
  const doc = page.locator(".sel-kdoc");
  await expect(doc.locator("[data-total]")).toHaveText("99");
  await expect(doc.locator('[data-warning="not-final"]').first()).toContainText("KESİNLEŞMEDİ");
  await expect(doc.locator('[data-warning="not-final"]').first()).toContainText("Bereket Tekstil");
  await expect(doc.locator(".sel-pack__open")).toContainText("AÇIK");
  await expect(page.locator(".sel-preview-info [data-warning]")).toBeVisible();
  const pdf = await page.pdf({ preferCSSPageSize: true });
  writeFileSync(info.outputPath("mutfak-dokumu-uzun.pdf"), pdf);
  const meta = pdfInfo(pdf);
  // özet + 21 + 78 kişilik paketleme: en az 3 sayfa
  expect(meta.pages).toBeGreaterThanOrEqual(3);
});

test("firma yetkilisi çıktılara erişemez; çıktı RPC'si çağrılmaz", async ({ page }) => {
  const db = await setup(page, standard, "yetkili");
  await page.goto(`/gunluk-secimler/ciktilar/etiket?gun=${TODAY}`);
  await expect(page.getByRole("heading", { level: 1, name: "Bu sayfaya erişimin yok" })).toBeVisible();
  await page.goto(summaryUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Bu sayfaya erişimin yok" })).toBeVisible();
  expect(db.rpc).toEqual([]);
});

test("erişilebilirlik: axe ve 390 px'te yatay kaydırma yok (özet, çıktılar, önizlemeler)", async ({
  page,
}) => {
  await setup(page);
  for (const url of [
    summaryUrl,
    `${outputsUrl}&kapsam=tumu`,
    `/gunluk-secimler/ciktilar/etiket?gun=${TODAY}`,
    `/gunluk-secimler/ciktilar/dokum?gun=${TODAY}&kapsam=tumu`,
  ]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Yükleniyor…")).toHaveCount(0);
    expect(axeSummary(await axe(page)), url).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await hasHorizontalScroll(page), url).toBe(false);
    expect(axeSummary(await axe(page)), url).toEqual([]);
  }
});

test("ekran görüntüleri (ekran ve baskı, gözle kontrol için)", async ({ page }, info) => {
  await setup(page);
  await page.goto(summaryUrl);
  await expect(page.locator("[data-dish]").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("ozet.png"), fullPage: true });
  await page.goto(`${outputsUrl}&kapsam=tumu`);
  await expect(page.locator('[data-pages="labels"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("ciktilar.png"), fullPage: true });
  await page.goto(`/gunluk-secimler/ciktilar/etiket?gun=${TODAY}&baslangic=3`);
  await expect(page.locator(".sel-sheet")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("etiket-onizleme.png"), fullPage: true });
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: info.outputPath("etiket-baski.png"), fullPage: true });
  await page.emulateMedia({ media: "screen" });
  await page.goto(`/gunluk-secimler/ciktilar/dokum?gun=${TODAY}&kapsam=tumu`);
  await expect(page.locator(".sel-kdoc [data-total]")).toBeVisible();
  await page.screenshot({ path: info.outputPath("dokum-onizleme.png"), fullPage: true });
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: info.outputPath("dokum-baski.png"), fullPage: true });
});
