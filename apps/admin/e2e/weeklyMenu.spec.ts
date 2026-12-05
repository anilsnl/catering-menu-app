// #14 Haftalık menü planlama. Supabase bu dosyadaki bellek içi taklitle (REST + RPC) karşılanır;
// kurallar (kilit, kopyalama) asıl olarak veritabanında, pgTAP: supabase/tests/database/weekly_menu.test.sql.
import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page, Route } from "@playwright/test";
import { addDays, mondayOf, todayIn, weekDays } from "../src/features/weeklyMenu/week.ts";
import { SUPABASE, expect, signInAs, test } from "./fixtures.ts";

const TZ = "Europe/Istanbul";
const THIS_MON = mondayOf(todayIn(TZ));
const NEXT = addDays(THIS_MON, 7); // testlerin düzenlediği hafta (ekranın varsayılanı bu hafta, #79)
const PREV = THIS_MON; // NEXT'in önceki haftası
const [MON, TUE, WED, THU, FRI, SAT, SUN] = weekDays(NEXT) as [string, ...string[]];

const P1 = "00000000-0000-0000-0000-00000000a001";
const P2 = "00000000-0000-0000-0000-00000000a002";
const CAT = { soup: 1, main: 2, side: 3, dessert: 4 } as const;

type Dish = {
  id: string;
  category_id: number;
  name_i18n: Record<string, string>;
  image_path: string | null;
  tags: string[];
  is_active: boolean;
};
const dish = (n: number, cat: keyof typeof CAT, tr: string, extra: Partial<Dish> = {}): Dish => ({
  id: `00000000-0000-0000-0000-0000000d${String(n).padStart(4, "0")}`,
  category_id: CAT[cat],
  name_i18n: { tr },
  image_path: null,
  tags: [],
  is_active: true,
  ...extra,
});
const D = {
  mercimek: dish(1, "soup", "Mercimek çorbası", {
    name_i18n: { tr: "Mercimek çorbası", en: "Red lentil soup" },
  }),
  ezogelin: dish(2, "soup", "Ezogelin", { tags: ["vegetarian"] }),
  yayla: dish(3, "soup", "Yayla çorbası"),
  tarhana: dish(4, "soup", "Tarhana"),
  domates: dish(5, "soup", "Domates çorbası"),
  izmir: dish(11, "main", "İzmir köfte"),
  tavuk: dish(12, "main", "Fırın tavuk"),
  nohut: dish(13, "main", "Nohut", { tags: ["vegetarian"] }),
  karniyarik: dish(14, "main", "Karnıyarık"),
  levrek: dish(15, "main", "Fırında levrek"),
  pilav: dish(21, "side", "Pirinç pilavı"),
  sutlac: dish(31, "dessert", "Sütlaç", { tags: ["vegetarian"] }),
  meyve: dish(32, "dessert", "Mevsim meyvesi", { tags: ["vegan"] }),
  eski: dish(33, "dessert", "Eski tatlı", { is_active: false }),
  kalkan: dish(16, "main", "Kalkan tava", { is_active: false }),
};

type Item = {
  id: string;
  weekly_menu_id: string;
  day: string;
  category_id: number;
  dish_id: string;
  sort: number;
};
type Menu = {
  id: string;
  package_id: string;
  week_start: string;
  status: string;
  published_at: string | null;
};
type Logged = { method: string; path: string; search: string; body: unknown };

/** Bellek içi Supabase: yalnızca bu ekranın kullandığı tablolar ve RPC'ler. */
class Db {
  menus: Menu[] = [];
  items: Item[] = [];
  overrides: Record<string, boolean> = {};
  rules: Record<string, { category_id: number; option_count: number }[]> = {
    [P1]: [
      { category_id: CAT.soup, option_count: 1 },
      { category_id: CAT.main, option_count: 2 },
      { category_id: CAT.dessert, option_count: 1 },
    ],
    [P2]: [],
  };
  dishes = Object.values(D);
  /** Gün → menü kapanışı; varsayılan 10:30 İstanbul (07:30Z). */
  deadline: Record<string, string> = {};
  log: Logged[] = [];
  /** Bir sonraki menu_items yazmasını sunucu hatasıyla reddet (yarış durumu). */
  rejectNextItemWrite: string | null = null;
  private seq = 0;

  id = (p: string) => `00000000-0000-0000-0000-${p}${String(++this.seq).padStart(12 - p.length, "0")}`;

  menu(pkg: string, week: string, status = "draft"): Menu {
    const m = {
      id: this.id("b"),
      package_id: pkg,
      week_start: week,
      status,
      published_at: status === "published" ? new Date().toISOString() : null,
    };
    this.menus.push(m);
    return m;
  }

  /** Gün → [yemek, …]; sıra verilen sırayla. */
  fill(m: Menu, days: Record<string, Dish[]>) {
    for (const [day, list] of Object.entries(days)) {
      const sorts: Record<number, number> = {};
      for (const d of list) {
        sorts[d.category_id] = (sorts[d.category_id] ?? -1) + 1;
        this.items.push({
          id: this.id("1"),
          weekly_menu_id: m.id,
          day,
          category_id: d.category_id,
          dish_id: d.id,
          sort: sorts[d.category_id]!,
        });
      }
    }
  }

  withDish = (i: Item) => {
    const { id, category_id, name_i18n, image_path, tags, is_active } = this.dishes.find(
      (d) => d.id === i.dish_id,
    )!;
    return { ...i, dish: { id, category_id, name_i18n, image_path, tags, is_active } };
  };

  isOpen = (day: string) =>
    this.overrides[day] ?? [1, 2, 3, 4, 5].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

  /** Gün adına göre (ör. "Pazartesi") ekrandaki sırayla kalem adları. */
  namesOn(day: string, cat: number) {
    return this.items
      .filter((i) => i.day === day && i.category_id === cat)
      .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
      .map((i) => this.dishes.find((d) => d.id === i.dish_id)!.name_i18n.tr);
  }

  writes = (path: string) => this.log.filter((l) => l.method !== "GET" && l.path === path);

  async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice("/rest/v1/".length);
    const q = url.searchParams;
    const method = req.method();
    const body = method === "GET" || method === "DELETE" ? undefined : req.postDataJSON();
    this.log.push({ method, path, search: url.search, body });
    const single = (req.headers()["accept"] ?? "").includes("vnd.pgrst.object");
    const ok = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(single && Array.isArray(data) ? data[0] : data),
      });
    const fail = (status: number, code: string, hint: string | null, message = hint ?? code) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ code, hint, message, details: null }),
      });
    const eq = (col: string) => q.get(col)?.replace(/^eq\./, "");

    switch (`${method} ${path}`) {
      case "GET packages":
        return ok([
          { id: P1, name_i18n: { tr: "Standart", en: "Standard" }, cover_path: null },
          { id: P2, name_i18n: { tr: "Premium" }, cover_path: null },
        ]);
      case "GET categories":
        return ok([
          { id: CAT.soup, key: "soup", name_i18n: { tr: "Çorba", en: "Soup" }, sort: 1 },
          { id: CAT.main, key: "main", name_i18n: { tr: "Ana yemek", en: "Main course" }, sort: 2 },
          { id: CAT.side, key: "side", name_i18n: { tr: "Yardımcı", en: "Side" }, sort: 3 },
          {
            id: CAT.dessert,
            key: "dessert",
            name_i18n: { tr: "Tatlı / meyve", en: "Dessert / fruit" },
            sort: 4,
          },
        ]);
      case "GET tenant_settings":
        return ok([{ default_workdays: [1, 2, 3, 4, 5] }]);
      case "GET package_rules":
        return ok(this.rules[eq("package_id")!] ?? []);
      case "GET weekly_menus":
        return ok(
          this.menus.filter((m) => m.package_id === eq("package_id") && m.week_start === eq("week_start")),
        );
      case "GET service_days": {
        const [from, to] = q.getAll("day").map((v) => v.slice(4));
        return ok(
          Object.entries(this.overrides)
            .filter(([d]) => d >= from! && d <= to!)
            .map(([day, is_open]) => ({ day, is_open })),
        );
      }
      case "GET menu_items":
        return ok(this.items.filter((i) => i.weekly_menu_id === eq("weekly_menu_id")).map(this.withDish));
      case "GET dishes":
        expect(q.get("is_active")).toBe("eq.true");
        return ok(this.dishes.filter((d) => d.is_active));
      case "POST rpc/menu_day_deadlines": {
        const b = body as { p_week_start: string };
        return ok(
          weekDays(b.p_week_start).map((day) => ({
            day,
            deadline: this.deadline[day] ?? `${day}T07:30:00+00:00`,
          })),
        );
      }
      case "POST weekly_menus": {
        const b = body as { package_id: string; week_start: string };
        return ok([this.menu(b.package_id, b.week_start)], 201);
      }
      case "PATCH weekly_menus": {
        const m = this.menus.find((x) => x.id === eq("id"))!;
        Object.assign(m, body);
        return ok([m]);
      }
      case "POST menu_items": {
        if (this.rejectNextItemWrite) {
          const hint = this.rejectNextItemWrite;
          this.rejectNextItemWrite = null;
          return fail(400, "P0001", hint);
        }
        const rows = (Array.isArray(body) ? body : [body]) as Item[];
        if (q.get("on_conflict") === "id") {
          for (const r of rows)
            Object.assign(
              this.items.find((i) => i.id === r.id)!,
              r,
            );
          return ok([], 201);
        }
        const out = [];
        for (const r of rows) {
          if (
            this.items.some(
              (i) => i.weekly_menu_id === r.weekly_menu_id && i.day === r.day && i.dish_id === r.dish_id,
            )
          )
            return fail(409, "23505", null, "duplicate key");
          const row = { ...r, id: this.id("2") };
          this.items.push(row);
          out.push(this.withDish(row));
        }
        return ok(out, 201);
      }
      case "DELETE menu_items":
        this.items = this.items.filter((i) => i.id !== eq("id"));
        return route.fulfill({ status: 204 });
      case "POST service_days": {
        const b = body as { day: string; is_open: boolean };
        this.overrides[b.day] = b.is_open;
        return ok([], 201);
      }
      case "POST rpc/copy_week": {
        const b = body as { p_package_id: string; p_from_week: string; p_to_week: string };
        const from = this.menus.find(
          (m) => m.package_id === b.p_package_id && m.week_start === b.p_from_week,
        );
        const src = this.items.filter((i) => i.weekly_menu_id === from?.id);
        if (!src.length) return fail(400, "P0001", "source_empty");
        const to =
          this.menus.find((m) => m.package_id === b.p_package_id && m.week_start === b.p_to_week) ??
          this.menu(b.p_package_id, b.p_to_week);
        if (to.status !== "draft") return fail(400, "P0001", "menu_published");
        if (this.items.some((i) => i.weekly_menu_id === to.id)) return fail(400, "P0001", "week_not_empty");
        const offset = (Date.parse(b.p_to_week) - Date.parse(b.p_from_week)) / 86_400_000;
        let copied = 0;
        let inactive = 0;
        let closed = 0;
        for (const i of src) {
          const day = addDays(i.day, offset);
          if (!this.dishes.find((d) => d.id === i.dish_id)!.is_active) inactive++;
          else if (!this.isOpen(day)) closed++;
          else {
            this.items.push({ ...i, id: this.id("3"), weekly_menu_id: to.id, day });
            copied++;
          }
        }
        return ok({ weekly_menu_id: to.id, copied, skipped_inactive: inactive, skipped_closed: closed });
      }
      default:
        return route.fallback();
    }
  }
}

async function setup(page: Page, prepare: (db: Db) => void = () => {}) {
  const db = new Db();
  prepare(db);
  await page.route(`${SUPABASE}/rest/v1/**`, (route) => db.handle(route));
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
  return db;
}

/** Önceki hafta: Pzt–Per kurala uygun, Cuma tatlısız, Salı'da pasif bir ana yemek fazladan. */
function previousWeek(db: Db) {
  const m = db.menu(P1, PREV, "published");
  const [pm, pt, pw, pth, pf] = weekDays(PREV);
  db.fill(m, {
    [pm!]: [D.mercimek, D.izmir, D.tavuk, D.sutlac],
    [pt!]: [D.ezogelin, D.nohut, D.karniyarik, D.kalkan, D.meyve],
    [pw!]: [D.yayla, D.levrek, D.izmir, D.sutlac],
    [pth!]: [D.tarhana, D.tavuk, D.nohut, D.meyve],
    [pf!]: [D.domates, D.karniyarik, D.levrek],
  });
}

const warningsRegion = (page: Page) => page.getByRole("region", { name: "Paket kuralı uyarıları" });
const day = (page: Page, name: string) => page.getByRole("region", { name: new RegExp(`^${name} `) });
const actions = (page: Page, dayName: string, dish: string) =>
  day(page, dayName).getByRole("button", { name: `${dish}: işlemler` });

test("adres verilmezse bu hafta açılır (#79)", async ({ page }) => {
  await setup(page);
  await page.goto("/haftalik-menu");
  await expect(page.getByRole("heading", { level: 1, name: "Haftalık Menü" })).toBeVisible();
  await expect(page.locator(`section[data-day="${THIS_MON}"]`)).toBeVisible();
  await expect(page.locator(`section[data-day="${NEXT}"]`)).toHaveCount(0);
});

test("kopyala + düzenle + yayınla: bir hafta dakikalar içinde kurulur", async ({ page }) => {
  const db = await setup(page, previousWeek);
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);

  await expect(page.getByRole("heading", { level: 1, name: "Haftalık Menü" })).toBeVisible();
  await expect(page.getByText(/^\d+\. hafta · Taslak$/)).toBeVisible();
  await expect(page.locator("section[data-day]")).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Yayınla" })).toBeDisabled();

  // 1. Önceki haftayı kopyala (tek RPC, atomik)
  await page.getByRole("button", { name: "Önceki haftayı kopyala" }).click();
  await expect(page.getByRole("status").filter({ hasText: "kopyalandı" })).toHaveText(
    "19 yemek kopyalandı. Atlanan: 1 pasif yemek, kapalı günlerde 0 yemek.",
  );
  expect(db.writes("rpc/copy_week").map((l) => l.body)).toEqual([
    { p_package_id: P1, p_from_week: PREV, p_to_week: NEXT },
  ]);
  await expect(day(page, "Salı").getByText("Kalkan tava")).toHaveCount(0);
  await expect(warningsRegion(page).getByText("Cuma: Tatlı / meyve eksik (0/1)")).toBeVisible();

  // 2. Boş yuvadan kütüphaneye: Türkçe karakter duyarsız arama
  await page.getByRole("button", { name: /Cuma, Tatlı \/ meyve: kütüphaneden seç$/ }).click();
  const picker = page.getByRole("dialog", { name: "Kütüphaneden seç" });
  await expect(picker.getByText(/Cuma.*Tatlı \/ meyve/).first()).toBeVisible();
  await picker.getByLabel("Yemek ara").fill("SUTLAC");
  await expect(picker.getByRole("listitem")).toHaveCount(1);
  await picker.getByRole("button", { name: /Sütlaç/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "eklendi" })).toHaveText("Sütlaç eklendi.");
  await expect(picker.getByRole("button", { name: /Sütlaç/ })).toBeDisabled();
  await picker.getByRole("button", { name: "Bitti" }).click();
  await expect(picker).toBeHidden();
  await expect(warningsRegion(page).getByText("Cuma: Tatlı / meyve eksik (0/1)")).toHaveCount(0);
  expect(db.namesOn(FRI!, CAT.dessert)).toEqual(["Sütlaç"]);

  // 3. Klavyeyle sırala: Pazartesi "İzmir köfte" bir aşağı
  await actions(page, "Pazartesi", "İzmir köfte").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Aşağı taşı" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(actions(page, "Pazartesi", "İzmir köfte")).toBeFocused();
  expect(db.namesOn(MON!, CAT.main)).toEqual(["Fırın tavuk", "İzmir köfte"]);
  await expect(day(page, "Pazartesi").getByRole("listitem")).toHaveText([
    /Mercimek/,
    /Fırın tavuk/,
    /İzmir köfte/,
    /Sütlaç/,
  ]);

  // 4. Başka güne taşı: Perşembe Nohut → Çarşamba (Çarşamba'da 3 ana yemek, Perşembe'de 1)
  await actions(page, "Perşembe", "Nohut").click();
  await page.getByRole("button", { name: "Çarşamba gününe taşı" }).click();
  await expect(actions(page, "Çarşamba", "Nohut")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "taşındı" })).toHaveText(
    "Nohut Çarşamba gününe taşındı.",
  );
  await expect(warningsRegion(page).getByText("Çarşamba: Ana yemek fazla (3/2)")).toBeVisible();
  await expect(warningsRegion(page).getByText("Perşembe: Ana yemek eksik (1/2)")).toBeVisible();

  // 5. Uyarı varken yayınla: onay penceresi uyarıları gün ve kategoriyle listeler
  await page.getByRole("button", { name: "Yayınla" }).click();
  const confirm = page.getByRole("dialog", { name: "Uyarılarla yayınlansın mı?" });
  await expect(confirm.getByRole("listitem")).toHaveText([
    "Çarşamba: Ana yemek fazla (3/2)",
    "Perşembe: Ana yemek eksik (1/2)",
  ]);
  await confirm.getByRole("button", { name: "Yine de yayınla" }).click();
  await expect(page.getByRole("status").filter({ hasText: "yayınlandı" })).toHaveText("Menü yayınlandı.");
  const patch = db.writes("weekly_menus").find((l) => l.method === "PATCH")!;
  expect(patch.body).toMatchObject({ status: "published" });
  expect(Date.parse((patch.body as { published_at: string }).published_at)).not.toBeNaN();
  await expect(page.getByText(/^\d+\. hafta · Yayında$/)).toBeVisible();
  await expect(page.getByText(/^Yayında · /)).toBeVisible();
  await expect(page.getByText(/Bu menü yayında/)).toBeVisible();
});

test("uyarılar gün ve kategori adıyla; onayda vazgeçilirse yayınlanmaz", async ({ page }) => {
  const db = await setup(page, (db) => {
    db.fill(db.menu(P1, NEXT), {
      [MON!]: [D.izmir, D.tavuk, D.nohut, D.sutlac],
      [TUE!]: [D.mercimek, D.izmir, D.tavuk, D.meyve],
      [WED!]: [D.mercimek, D.izmir, D.tavuk, D.meyve],
      [THU!]: [D.mercimek, D.izmir, D.tavuk, D.meyve],
      [FRI!]: [D.mercimek, D.izmir, D.tavuk, D.pilav],
    });
  });
  await page.goto(`/haftalik-menu?hafta=${NEXT}&paket=${P1}`);
  const warnings = page.getByRole("region", { name: "Paket kuralı uyarıları" });
  await expect(warnings.getByRole("listitem")).toHaveText([
    "Pazartesi: Çorba eksik (0/1)",
    "Pazartesi: Ana yemek fazla (3/2)",
    "Cuma: Tatlı / meyve eksik (0/1)",
    "Cuma: Yardımcı fazla (1/0)",
  ]);
  // Kategori başlığında da sayı
  await expect(day(page, "Pazartesi").getByRole("heading", { name: /Çorba/ })).toContainText("0/1");

  await page.getByRole("button", { name: "Yayınla" }).click();
  const confirm = page.getByRole("dialog", { name: "Uyarılarla yayınlansın mı?" });
  await expect(confirm.getByRole("listitem")).toHaveCount(4);
  await confirm.getByRole("button", { name: "Vazgeç" }).click();
  await expect(confirm).toBeHidden();
  expect(db.writes("weekly_menus")).toEqual([]);
  await expect(page.getByText(/^\d+\. hafta · Taslak$/)).toBeVisible();
});

test("kapatılan gün soluk ve seçilemez; Cumartesi açılınca kolon olur; gün başlığından aç/kapat", async ({
  page,
}) => {
  const db = await setup(page, (db) => {
    db.overrides[TUE!] = false;
    db.overrides[SAT!] = true;
  });
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await expect(page.locator("section[data-day]")).toHaveCount(6);
  const tue = day(page, "Salı");
  await expect(tue.getByText("Kapalı", { exact: true })).toBeVisible();
  await expect(tue.getByRole("button", { name: /kütüphaneden seç/ })).toHaveCount(0);
  await expect(day(page, "Cumartesi").getByRole("button", { name: /kütüphaneden seç/ })).toHaveCount(3);

  // Gün başlığındaki menüden Çarşamba'yı kapat
  await day(page, "Çarşamba")
    .getByRole("button", { name: /gün işlemleri/ })
    .click();
  await page.getByRole("button", { name: "Günü kapat" }).click();
  await expect(day(page, "Çarşamba").getByText("Kapalı", { exact: true })).toBeVisible();
  expect(db.writes("service_days").map((l) => l.body)).toEqual([{ day: WED, is_open: false }]);
  await expect(day(page, "Çarşamba").getByRole("button", { name: /gün işlemleri/ })).toBeFocused();

  // Salı'yı yeniden aç
  await tue.getByRole("button", { name: /gün işlemleri/ }).click();
  await page.getByRole("button", { name: "Günü aç" }).click();
  await expect(tue.getByRole("button", { name: /kütüphaneden seç/ })).toHaveCount(3);

  // Gizli Pazar'ı "Gün aç" menüsünden aç
  await page.getByRole("button", { name: "Gün aç", exact: true }).click();
  await page.getByRole("button", { name: /Pazar gününü aç$/ }).click();
  await expect(page.locator("section[data-day]")).toHaveCount(7);
  expect(db.writes("service_days").at(-1)!.body).toEqual({ day: SUN, is_open: true });
  await expect(page.getByRole("button", { name: "Gün aç", exact: true })).toHaveCount(0);
});

test("yayındaki menü: kapanışı geçen gün kilitli, diğer günler uyarıyla düzenlenir; sunucu reddi gösterilir", async ({
  page,
}) => {
  const db = await setup(page, (db) => {
    db.fill(db.menu(P1, NEXT, "published"), {
      [MON!]: [D.mercimek, D.izmir, D.tavuk, D.sutlac],
      [TUE!]: [D.mercimek, D.izmir],
    });
    db.deadline[MON!] = new Date(Date.now() - 60_000).toISOString();
  });
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await expect(page.getByText(/Bu menü yayında\. Değişiklikler çalışanlara hemen yansır/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Önceki haftayı kopyala" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Yayınla" })).toHaveCount(0);

  const mon = day(page, "Pazartesi");
  await expect(mon.getByText("Kilitli", { exact: true })).toBeVisible();
  await expect(mon.getByRole("button")).toHaveCount(0);
  await expect(day(page, "Salı").getByText("Kapanış 10:30")).toBeVisible();
  // Kilitli güne taşıma seçeneği yok
  await actions(page, "Salı", "İzmir köfte").click();
  await expect(page.getByRole("button", { name: "Pazartesi gününe taşı" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(actions(page, "Salı", "İzmir köfte")).toBeFocused();
  await expect(page.getByRole("button", { name: "Menüden çıkar" })).toHaveCount(0);

  // Kapanış ekran açıkken geçerse sunucu reddeder; mesaj sözlükten
  db.rejectNextItemWrite = "menu_locked";
  await day(page, "Salı")
    .getByRole("button", { name: /Tatlı \/ meyve: kütüphaneden seç/ })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Sütlaç/ })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Bu günün kapanış saati geçti; yayındaki menü değiştirilemez.",
  );
});

test("picker: the result of an add is shown and announced inside the picker; focus stays on the dish (#119)", async ({
  page,
}) => {
  const db = await setup(page, (db) => db.fill(db.menu(P1, NEXT), { [MON!]: [D.izmir] }));
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await day(page, "Pazartesi").getByRole("button", { name: "Ana yemek: kütüphaneden seç" }).click();
  const picker = page.getByRole("dialog", { name: "Kütüphaneden seç" });

  // Success: announced inside the picker; the pressed row keeps focus and now reads "Eklendi"
  const tavuk = picker.getByRole("button", { name: "Fırın tavuk" });
  await tavuk.click();
  await expect(picker.getByRole("status").filter({ hasText: "eklendi" })).toHaveText("Fırın tavuk eklendi.");
  await expect(tavuk).toContainText("Eklendi");
  await expect(tavuk).toHaveAttribute("aria-disabled", "true");
  await expect(tavuk).toBeFocused();
  await page.keyboard.press("Enter");
  const posts = (dishId: string) =>
    db.writes("menu_items").filter((l) => (l.body as Item | undefined)?.dish_id === dishId);
  expect(posts(D.tavuk.id)).toHaveLength(1);

  // Failure: shown and announced inside the picker, next to its actions; nothing goes behind the modal
  db.rejectNextItemWrite = "menu_locked";
  const levrek = picker.getByRole("button", { name: "Fırında levrek" });
  await levrek.click();
  await expect(picker.getByRole("alert")).toHaveText(
    "Bu günün kapanış saati geçti; yayındaki menü değiştirilemez.",
  );
  await expect(picker.getByRole("alert")).toBeVisible();
  await expect(levrek).toBeFocused();
  await expect(page.locator(".wm-error")).toBeEmpty();
  expect(axeSummary(await axe(page))).toEqual([]);

  // The next attempt clears the old message
  await picker.getByRole("button", { name: "Karnıyarık" }).click();
  await expect(picker.getByRole("status").filter({ hasText: "eklendi" })).toHaveText("Karnıyarık eklendi.");
  await expect(picker.getByRole("alert")).toBeEmpty();
});

test("picker: closing returns focus to the slot, or to the last added dish once the slot is full (#119)", async ({
  page,
}) => {
  await setup(page, (db) => db.fill(db.menu(P1, NEXT), { [MON!]: [D.izmir] }));
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  const slot = day(page, "Pazartesi").getByRole("button", { name: "Ana yemek: kütüphaneden seç" });
  const picker = page.getByRole("dialog", { name: "Kütüphaneden seç" });
  await slot.click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(slot).toBeFocused();

  // The second main course fills the slot (2/2) and its add button goes away
  await slot.click();
  await picker.getByRole("button", { name: "Fırın tavuk" }).click();
  await expect(picker.getByRole("status").filter({ hasText: "eklendi" })).toBeVisible();
  await picker.getByRole("button", { name: "Bitti" }).click();
  await expect(picker).toBeHidden();
  await expect(slot).toHaveCount(0);
  await expect(actions(page, "Pazartesi", "Fırın tavuk")).toBeFocused();
});

test("picker: a failed library load is shown inside the picker and can be retried there (#119)", async ({
  page,
}) => {
  await setup(page);
  let fail = true;
  await page.route(`${SUPABASE}/rest/v1/dishes*`, (route) =>
    fail
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "boom" }),
        })
      : route.fallback(),
  );
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await day(page, "Pazartesi").getByRole("button", { name: "Çorba: kütüphaneden seç" }).click();
  const picker = page.getByRole("dialog", { name: "Kütüphaneden seç" });
  await expect(picker.getByRole("alert")).toHaveText("İşlem tamamlanamadı. Tekrar dene.");
  await expect(picker.getByText("Yükleniyor…")).toHaveCount(0);
  await expect(page.locator(".wm-error")).toBeEmpty();

  // Retry in place: a second failure keeps the button; a success shows the list and focus moves to the search.
  const retry = picker.getByRole("button", { name: "Tekrar dene" });
  await retry.click();
  await expect(picker.getByRole("alert")).toHaveText("İşlem tamamlanamadı. Tekrar dene.");
  await expect(retry).toBeFocused();
  fail = false;
  await retry.click();
  await expect(picker.getByRole("button", { name: "Mercimek çorbası" })).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(picker.getByRole("alert")).toBeEmpty();
  await expect(picker.getByLabel("Yemek ara")).toBeFocused();
});

test("kütüphane: yalnızca aktif yemekler, Türkçe karakter duyarsız arama, kategori filtresi", async ({
  page,
}) => {
  await setup(page, (db) => db.fill(db.menu(P1, NEXT), { [MON!]: [D.izmir] }));
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await day(page, "Pazartesi")
    .getByRole("button", { name: /Ana yemek: kütüphaneden seç/ })
    .click();
  const picker = page.getByRole("dialog", { name: "Kütüphaneden seç" });
  // Yuvanın kategorisiyle açılır; pasif "Kalkan tava" yok, gündeki yemek "Eklendi"
  await expect(picker.getByRole("button", { name: "Ana yemek", pressed: true })).toBeVisible();
  await expect(picker.getByRole("listitem")).toHaveText([
    /Fırın tavuk/,
    /Fırında levrek/,
    /İzmir köfte.*Eklendi/,
    /Karnıyarık/,
    /Nohut/,
  ]);
  await expect(picker.getByRole("button", { name: /İzmir köfte/ })).toBeDisabled();

  await picker.getByRole("button", { name: "Tümü" }).click();
  await expect(picker.getByRole("status").filter({ hasText: /yemek$/ })).toHaveText("13 yemek");
  await expect(picker.getByText("Eski tatlı")).toHaveCount(0);
  await picker.getByLabel("Yemek ara").fill("IZMIR");
  await expect(picker.getByRole("listitem")).toHaveText([/İzmir köfte/]);
  await picker.getByLabel("Yemek ara").fill("corba");
  await expect(picker.getByRole("listitem")).toHaveCount(3);
  await picker.getByLabel("Yemek ara").fill("lentil");
  await expect(picker.getByRole("listitem")).toHaveText([/Mercimek çorbası/]);
  await picker.getByLabel("Yemek ara").fill("zzz");
  await expect(picker.getByText("Aramaya uyan aktif yemek yok.")).toBeVisible();
});

test("kopyalama: dolu haftada istek gitmez; boş önceki hafta sunucu mesajıyla", async ({ page }) => {
  const db = await setup(page, (db) => db.fill(db.menu(P1, NEXT), { [MON!]: [D.izmir] }));
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await page.getByRole("button", { name: "Önceki haftayı kopyala" }).click();
  await expect(page.getByRole("alert")).toHaveText(/Bu hafta boş değil/);
  expect(db.writes("rpc/copy_week")).toEqual([]);

  await page.getByRole("button", { name: "Önceki hafta", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`hafta=${PREV}`));
  await page.getByRole("button", { name: "Önceki haftayı kopyala" }).click();
  await expect(page.getByRole("alert")).toHaveText("Önceki haftada kopyalanacak menü yok.");

  // Paket değişince o paketin haftası (kuralsız paket: tüm kategoriler, uyarı yok)
  // Adres güncellemesi geçiş (transition) içinde uygulanır; seçim bir an sonra görünür
  await page.getByRole("radio", { name: "Premium" }).click();
  await expect(page.getByRole("radio", { name: "Premium" })).toBeChecked();
  await expect(page).toHaveURL(new RegExp(`paket=${P2}`));
  await expect(page.getByText(/Bu paketin kuralı yok/)).toBeVisible();
  await expect(day(page, "Pazartesi").getByRole("button", { name: /kütüphaneden seç/ })).toHaveCount(4);
});

test("erişilebilirlik: axe, 390 px'te yatay kaydırma yok, pencereler dahil", async ({ page }) => {
  await setup(page, (db) => {
    previousWeek(db);
    db.overrides[TUE!] = false;
    db.overrides[SAT!] = true;
    db.fill(db.menu(P1, NEXT), {
      [MON!]: [D.mercimek, D.izmir, D.tavuk, D.nohut, D.sutlac],
      [WED!]: [D.ezogelin, D.levrek],
    });
  });
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await expect(page.locator("section[data-day]")).toHaveCount(6);
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await actions(page, "Pazartesi", "İzmir köfte").click();
  expect(axeSummary(await axe(page))).toEqual([]);
  await page.keyboard.press("Escape");

  await day(page, "Çarşamba")
    .getByRole("button", { name: /Tatlı \/ meyve: kütüphaneden seç/ })
    .click();
  await expect(page.getByRole("dialog").getByRole("listitem").first()).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Yayınla" }).click();
  await expect(page.getByRole("dialog", { name: "Uyarılarla yayınlansın mı?" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  const db = await setup(page, (db) => {
    const m = db.menu(P1, NEXT);
    db.rules[P1] = [
      { category_id: CAT.soup, option_count: 2 },
      { category_id: CAT.main, option_count: 3 },
      { category_id: CAT.side, option_count: 1 },
      { category_id: CAT.dessert, option_count: 2 },
    ];
    db.fill(m, {
      [MON!]: [D.mercimek, D.ezogelin, D.tavuk, D.izmir, D.nohut, D.pilav, D.sutlac, D.meyve],
      [TUE!]: [D.yayla, D.domates, D.izmir, D.tavuk, D.levrek, D.pilav, D.sutlac, D.meyve],
      [WED!]: [D.tarhana, D.mercimek, D.levrek, D.nohut, D.karniyarik, D.pilav, D.meyve],
      [THU!]: [D.mercimek, D.yayla, D.karniyarik, D.tavuk, D.nohut, D.pilav, D.sutlac, D.meyve],
      [FRI!]: [D.ezogelin, D.domates, D.izmir, D.levrek, D.nohut, D.pilav],
    });
  });
  await page.goto(`/haftalik-menu?hafta=${NEXT}`);
  await expect(page.locator("section[data-day]")).toHaveCount(5);
  await page.screenshot({ path: info.outputPath("haftalik-menu.png"), fullPage: true });
  await actions(page, "Salı", "İzmir köfte").click();
  await page.screenshot({ path: info.outputPath("islem-menusu.png") });
  await page.keyboard.press("Escape");
  await day(page, "Cuma")
    .getByRole("button", { name: /Tatlı \/ meyve: kütüphaneden seç/ })
    .click();
  await expect(page.getByRole("dialog").getByRole("listitem").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("kutuphane.png") });
  db.rejectNextItemWrite = "menu_locked";
  await page.getByRole("dialog").getByRole("button", { name: "Sütlaç" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).not.toBeEmpty();
  await page.screenshot({ path: info.outputPath("kutuphane-hata.png") });
});
