import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { PEOPLE, SUPABASE, expect, signInAs, test } from "./fixtures.ts";

// Ayarlar (#19). Supabase taklidi testin kendi kayıtlarıyla (sonra kaydedilen önce eşleşir).
// "Bugün" 4 Aralık 2026 Cuma (Europe/Istanbul); takvim Aralık 2026.

const NOW = new Date("2026-12-04T09:00:00+03:00");

type Settings = {
  default_cutoff_time: string;
  default_workdays: number[];
  login_max_attempts: number;
  login_lock_minutes: number;
  kvkk_url: string | null;
  selection_retention_months: number;
};
const SETTINGS = (): Settings => ({
  default_cutoff_time: "10:30:00",
  default_workdays: [1, 2, 3, 4, 5],
  login_max_attempts: 5,
  login_lock_minutes: 15,
  kvkk_url: null,
  selection_retention_months: 24,
});

type Override = { is_open: boolean; note: string | null };
/** 19 Aralık Cumartesi açık (Telafi), 24 Aralık Perşembe kapalı (not yok). */
const OVERRIDES = (): Record<string, Override> => ({
  "2026-12-19": { is_open: true, note: "Telafi" },
  "2026-12-24": { is_open: false, note: null },
});

const U = {
  ayse: PEOPLE.admin.id,
  serap: "00000000-0000-0000-0000-0000000000b2",
  eski: "00000000-0000-0000-0000-0000000000b9",
};
const F = { aksoy: "00000000-0000-0000-0000-00000000f001", nova: "00000000-0000-0000-0000-00000000f003" };

type Entry = {
  id: number;
  at: string;
  actor: string | null;
  table_name: string;
  row_key: string | null;
  action: string;
  changes: Record<string, { old: unknown; new: unknown }>;
};

/** Sunucunun sırası: en yeni önce. İlk sayfa 20 kayıt, ikinci sayfa 2. */
const AUDIT = (): Entry[] => {
  const top: Omit<Entry, "id">[] = [
    {
      at: "2026-12-04T07:30:00Z",
      actor: U.ayse,
      table_name: "tenant_settings",
      row_key: "true",
      action: "update",
      changes: { default_cutoff_time: { old: "10:00:00", new: "10:30:00" } },
    },
    {
      at: "2026-12-04T07:20:00Z",
      actor: U.ayse,
      table_name: "firm_admins",
      row_key: U.serap,
      action: "insert",
      changes: { firm_id: { old: null, new: F.nova } },
    },
    {
      at: "2026-12-04T07:10:00Z",
      actor: U.ayse,
      table_name: "profiles",
      row_key: U.eski,
      action: "delete",
      changes: { role: { old: "firm_admin", new: null }, full_name: { old: "Eski Yetkili", new: null } },
    },
    {
      at: "2026-12-04T07:00:00Z",
      actor: U.ayse,
      table_name: "service_days",
      row_key: "2026-12-19",
      action: "insert",
      changes: {
        day: { old: null, new: "2026-12-19" },
        is_open: { old: null, new: true },
        note: { old: null, new: "Telafi" },
      },
    },
    {
      at: "2026-12-03T21:00:00Z",
      actor: null,
      table_name: "firms",
      row_key: F.aksoy,
      action: "update",
      changes: { quota: { old: 10, new: 12 } },
    },
  ];
  const filler = Array.from({ length: 17 }, (_, i) => ({
    at: `2026-12-0${1 + (i % 2)}T08:00:00Z`,
    actor: U.ayse,
    table_name: "service_days",
    row_key: `2026-11-${String(10 + i).padStart(2, "0")}`,
    action: "delete",
    changes: { day: { old: `2026-11-${10 + i}`, new: null }, is_open: { old: false, new: null } },
  }));
  return [...top, ...filler].map((e, i, all) => ({ ...e, id: all.length - i }));
};

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const isoDow = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

type Reply = { status: number; json?: unknown };

async function mockSettings(
  page: Page,
  opts: { settingsPatch?: Reply; serviceDays?: Reply[]; auditFails?: boolean } = {},
) {
  await page.clock.setFixedTime(NOW);
  let settings = SETTINGS();
  const overrides = OVERRIDES();
  const dayReplies = [...(opts.serviceDays ?? [])];
  const calls = {
    settingsPatch: [] as Record<string, unknown>[],
    calendar: [] as string[],
    dayWrites: [] as { method: string; query: string; body: unknown }[],
    audit: [] as string[],
  };

  const calendar = (first: string) => {
    const [y, m] = first.split("-").map(Number) as [number, number];
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: days }, (_, i) => {
      const day = iso(y, m, i + 1);
      const o = overrides[day];
      return {
        day,
        is_open: o ? o.is_open : settings.default_workdays.includes(isoDow(day)),
        source: o ? "override" : "default",
        note: o?.note ?? null,
      };
    });
  };

  await page.route(`${SUPABASE}/rest/v1/tenant_settings*`, async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: [settings] });
    if (req.method() === "PATCH") {
      const body = req.postDataJSON() as Record<string, unknown>;
      calls.settingsPatch.push(body);
      if (opts.settingsPatch) return route.fulfill(opts.settingsPatch);
      settings = { ...settings, ...body } as Settings;
      if (typeof body.default_cutoff_time === "string") {
        settings.default_cutoff_time = `${body.default_cutoff_time}:00`;
      }
      return route.fulfill({ json: settings });
    }
    return route.fulfill({ status: 405, body: "" });
  });

  await page.route(`${SUPABASE}/rest/v1/service_days*`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postData() ? (req.postDataJSON() as unknown) : null;
    calls.dayWrites.push({ method: req.method(), query: url.search, body });
    const reply = dayReplies.shift();
    if (reply && reply.status >= 400) return route.fulfill({ status: reply.status, json: reply.json ?? {} });
    const day = url.searchParams.get("day")?.replace(/^eq\./, "");
    if (req.method() === "POST") {
      const row = (Array.isArray(body) ? body[0] : body) as { day: string; is_open: boolean };
      overrides[row.day] = { is_open: row.is_open, note: overrides[row.day]?.note ?? null };
      return route.fulfill({ status: 201, body: "" });
    }
    if (req.method() === "DELETE" && day) {
      delete overrides[day];
      return route.fulfill({ status: 204, body: "" });
    }
    if (req.method() === "PATCH" && day && overrides[day]) {
      overrides[day].note = (body as { note: string | null }).note;
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 400, json: { message: "beklenmeyen" } });
  });

  await page.route(`${SUPABASE}/rest/v1/settings_audit*`, async (route) => {
    const url = new URL(route.request().url());
    calls.audit.push(url.search);
    if (opts.auditFails) return route.fulfill({ status: 500, json: { message: "x" } });
    const before = Number(url.searchParams.get("id")?.replace(/^lt\./, "") ?? Infinity);
    const limit = Number(url.searchParams.get("limit") ?? 20);
    return route.fulfill({
      json: AUDIT()
        .filter((e) => e.id < before)
        .slice(0, limit),
    });
  });

  await page.route(`${SUPABASE}/rest/v1/firms*`, (route) =>
    route.fulfill({
      json: [
        { id: F.aksoy, name: "Aksoy Lojistik" },
        { id: F.nova, name: "Nova Yazılım" },
      ],
    }),
  );
  await page.route(`${SUPABASE}/rest/v1/packages*`, (route) => route.fulfill({ json: [] }));

  await page.route(`${SUPABASE}/rest/v1/rpc/*`, async (route) => {
    const req = route.request();
    const fn = new URL(req.url()).pathname.split("/").pop();
    const body = (req.postDataJSON() ?? {}) as Record<string, string>;
    if (fn === "service_calendar") {
      calls.calendar.push(body.p_month!);
      return route.fulfill({ json: calendar(body.p_month!) });
    }
    if (fn === "admin_users") {
      return route.fulfill({
        json: [
          { user_id: U.ayse, email: "admin@test.local", full_name: "Ayşe Admin", role: "catering_admin" },
          { user_id: U.serap, email: "serap@aksoy.test", full_name: "Serap Aksoy", role: "firm_admin" },
        ],
      });
    }
    return route.fulfill({ status: 404, json: { message: "yok" } });
  });
  return calls;
}

const day = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const calendarCard = (page: Page) => page.getByRole("region", { name: "Servis takvimi" });

test.beforeEach(async ({ page }) => {
  // Testler Türkçe metinlerle yazıldı; tarayıcı dili ne olursa olsun tr
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

test("takvim: varsayılandan farklı günler vurgulu, not görünür, geçmiş günler kapalı; erişilebilir", async ({
  page,
}) => {
  const calls = await mockSettings(page);
  await page.goto("/ayarlar");
  await expect(page.getByRole("heading", { level: 1, name: "Ayarlar" })).toBeVisible();
  // Ay adreste yoksa bu ay (tenant saat dilimi)
  await expect(calendarCard(page).getByRole("group", { name: "Ay" })).toContainText("Aralık 2026");
  expect(calls.calendar).toEqual(["2026-12-01"]);

  const sat = day(page, "19 Aralık Cumartesi");
  await expect(sat).toHaveAttribute("aria-pressed", "true");
  await expect(sat).toHaveAttribute("data-differs", "true");
  await expect(sat).toHaveAccessibleDescription("Açık, Telafi, varsayılandan farklı");
  await expect(sat).toContainText("Telafi");

  const thu = day(page, "24 Aralık Perşembe");
  await expect(thu).toHaveAttribute("aria-pressed", "false");
  await expect(thu).toHaveAccessibleDescription("Kapalı, varsayılandan farklı");

  const sun = day(page, "20 Aralık Pazar");
  await expect(sun).toHaveAttribute("aria-pressed", "false");
  await expect(sun).not.toHaveAttribute("data-differs");

  await expect(day(page, "4 Aralık Cuma")).toHaveAttribute("aria-current", "date");
  await expect(day(page, "3 Aralık Perşembe")).toBeDisabled();
  await expect(day(page, "3 Aralık Perşembe")).toHaveAccessibleDescription(/Geçmiş günler değiştirilemez/);
  await expect(day(page, "4 Aralık Cuma")).toBeEnabled();

  // İstisnalar listesi
  const list = page.getByRole("region", { name: "Bu aydaki istisnalar" }).getByRole("listitem");
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("19 Aralık Cumartesi");
  await expect(page.getByLabel("19 Aralık Cumartesi notu")).toHaveValue("Telafi");

  // Dokunma alanı: her etkin gün en az 44 × 44 px
  for (const b of await calendarCard(page).locator("button.set-day:enabled").all()) {
    const box = await b.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("güne dokununca açılır/kapanır; varsayılana dönünce satır silinir; hata olursa geri alınır", async ({
  page,
}) => {
  const calls = await mockSettings(page, {
    serviceDays: [
      { status: 201 },
      { status: 204 },
      { status: 403, json: { code: "42501", message: "x" } },
      // Sayfa açıkken gün geçmişe düştüyse sunucu reddeder (#100)
      { status: 400, json: { code: "P0001", hint: "past_day", message: "x" } },
    ],
  });
  await page.goto("/ayarlar?ay=2026-12");
  const mon = day(page, "14 Aralık Pazartesi");
  await expect(mon).toHaveAttribute("aria-pressed", "true");
  const auditBefore = calls.audit.length;

  await mon.click();
  await expect(mon).toHaveAttribute("aria-pressed", "false");
  await expect(mon).toHaveAttribute("data-differs", "true");
  await expect(
    page.getByRole("status").filter({ hasText: "14 Aralık Pazartesi servise kapatıldı." }),
  ).toBeVisible();
  expect(calls.dayWrites[0]).toMatchObject({ method: "POST" });
  const body = calls.dayWrites[0]!.body;
  expect(Array.isArray(body) ? body[0] : body).toEqual({ day: "2026-12-14", is_open: false });
  // Değişiklik kaydı yenilenir
  await expect.poll(() => calls.audit.length).toBeGreaterThan(auditBefore);
  await expect(page.getByRole("region", { name: "Bu aydaki istisnalar" }).getByRole("listitem")).toHaveCount(
    3,
  );

  // Tekrar dokununca varsayılana döner: satır silinir (iş günleri sonradan değişirse günü sabitlemesin)
  await mon.click();
  await expect(mon).toHaveAttribute("aria-pressed", "true");
  await expect(mon).not.toHaveAttribute("data-differs");
  await expect(
    page.getByRole("status").filter({ hasText: "14 Aralık Pazartesi varsayılana döndü (Açık)." }),
  ).toBeVisible();
  expect(calls.dayWrites[1]).toMatchObject({ method: "DELETE", query: "?day=eq.2026-12-14", body: null });

  // Sunucu reddederse gün eski hâline döner ve hata duyurulur
  const tue = day(page, "15 Aralık Salı");
  await tue.click();
  await expect(page.getByRole("alert").filter({ hasText: "15 Aralık Salı kaydedilemedi" })).toBeVisible();
  await expect(tue).toHaveAttribute("aria-pressed", "true");
  await expect(tue).not.toHaveAttribute("data-differs");
  await expect(tue).toBeFocused();

  // Sunucu günü geçmiş sayarsa (#100) ayrı mesaj
  const wed = day(page, "16 Aralık Çarşamba");
  await wed.click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "16 Aralık Çarşamba geçmiş bir gün; servis durumu değiştirilemez." }),
  ).toBeVisible();
  await expect(wed).toHaveAttribute("aria-pressed", "true");

  // Geçmiş gün değiştirilemez: istek gitmez
  await day(page, "2 Aralık Çarşamba").click({ force: true });
  expect(calls.dayWrites).toHaveLength(4);
});

test("istisna notu kaydedilir; varsayılana döndür günü sıfırlar", async ({ page }) => {
  const calls = await mockSettings(page);
  await page.goto("/ayarlar?ay=2026-12");
  const note = page.getByLabel("24 Aralık Perşembe notu");
  await note.fill("  Arife  ");
  await page.getByRole("button", { name: "Notu kaydet: 24 Aralık Perşembe" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "24 Aralık Perşembe notu kaydedildi." }),
  ).toBeVisible();
  expect(calls.dayWrites[0]).toEqual({
    method: "PATCH",
    query: "?day=eq.2026-12-24",
    body: { note: "Arife" },
  });
  await expect(day(page, "24 Aralık Perşembe")).toContainText("Arife");
  await expect(note).toHaveValue("Arife");

  await page.getByRole("button", { name: "Varsayılana döndür: 19 Aralık Cumartesi" }).click();
  await expect(day(page, "19 Aralık Cumartesi")).toHaveAttribute("aria-pressed", "false");
  await expect(day(page, "19 Aralık Cumartesi")).not.toHaveAttribute("data-differs");
  expect(calls.dayWrites[1]).toMatchObject({ method: "DELETE", query: "?day=eq.2026-12-19" });
  await expect(page.getByRole("region", { name: "Bu aydaki istisnalar" }).getByRole("listitem")).toHaveCount(
    1,
  );
});

test("ay değiştirilir, adreste tutulur", async ({ page }) => {
  const calls = await mockSettings(page);
  await page.goto("/ayarlar?ay=2026-12");
  await page.getByRole("button", { name: "Sonraki ay" }).click();
  await expect(page).toHaveURL(/\/ayarlar\?ay=2027-01$/);
  await expect(calendarCard(page).getByRole("group", { name: "Ay" })).toContainText("Ocak 2027");
  await expect(day(page, "2 Ocak Cumartesi")).toBeEnabled();
  await expect(page.getByText("Bu ay bütün günler varsayılan.")).toBeVisible();
  await page.getByRole("button", { name: "Önceki ay" }).click();
  await page.getByRole("button", { name: "Önceki ay" }).click();
  await expect(page).toHaveURL(/\?ay=2026-11$/);
  // Geçmiş ay: bütün günler değiştirilemez
  await expect(calendarCard(page).locator("button.set-day:enabled")).toHaveCount(0);
  // İstek, ekran güncellendikten sonra tamamlanabiliyor (CI'da yük altında görüldü): bekleyerek doğrula.
  await expect.poll(() => calls.calendar).toEqual(["2026-12-01", "2027-01-01", "2026-12-01", "2026-11-01"]);
});

test("varsayılanlar: doğrulama, yalnızca değişen alanlar yazılır, takvim yeniden hesaplanır", async ({
  page,
}) => {
  const calls = await mockSettings(page);
  await page.goto("/ayarlar?ay=2026-12");
  const form = page.getByRole("region", { name: "Varsayılanlar" });
  await expect(form.getByText("5 hatalı denemeden sonra giriş 15 dakika kilitlenir.")).toBeVisible();

  // Doğrulama: istek gitmez, ilk hatalı alana odaklanılır
  const attempts = form.getByLabel("Hatalı giriş sınırı");
  await attempts.fill("0");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(attempts).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByText("1 ile 50 arasında bir tam sayı yaz.")).toBeVisible();
  await expect(attempts).toBeFocused();
  expect(calls.settingsPatch).toEqual([]);

  await attempts.fill("3");
  const saturday = form.getByRole("button", { name: "Cumartesi", exact: true });
  await saturday.click();
  await expect(saturday).toHaveAttribute("aria-pressed", "true");
  await form.getByLabel("Varsayılan kapanış saati").fill("11:00");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(form.getByRole("status")).toHaveText("Kaydedildi.");
  expect(calls.settingsPatch).toEqual([
    { default_workdays: [1, 2, 3, 4, 5, 6], default_cutoff_time: "11:00", login_max_attempts: 3 },
  ]);
  await expect(form.getByText("3 hatalı denemeden sonra giriş 15 dakika kilitlenir.")).toBeVisible();

  // İş günleri değişti: takvim yeniden yüklenir; açık Cumartesi artık varsayılanla aynı
  await expect.poll(() => calls.calendar.length).toBe(2);
  await expect(day(page, "19 Aralık Cumartesi")).not.toHaveAttribute("data-differs");
  await expect(day(page, "26 Aralık Cumartesi")).toHaveAttribute("aria-pressed", "true");

  // Değişiklik yoksa istek gitmez
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(form.getByRole("status")).toHaveText("Değişiklik yok.");
  expect(calls.settingsPatch).toHaveLength(1);

  // Hiç gün seçilmezse kaydedilmez
  for (const d of ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]) {
    await form.getByRole("button", { name: d, exact: true }).click();
  }
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(form.getByText("En az bir gün seç.")).toBeVisible();
  await expect(form.getByRole("button", { name: "Pazartesi", exact: true })).toBeFocused();
  expect(calls.settingsPatch).toHaveLength(1);
});

test("KVKK ve saklama: https zorunlu, sunucu hatası anlaşılır gösterilir", async ({ page }) => {
  const calls = await mockSettings(page, {
    settingsPatch: { status: 403, json: { code: "42501", message: "yetki" } },
  });
  await page.goto("/ayarlar?ay=2026-12");
  const form = page.getByRole("region", { name: "KVKK ve saklama" });
  const url = form.getByLabel("Aydınlatma metni bağlantısı");
  await url.fill("http://aroma.test/kvkk");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(form.getByText("https:// ile başlayan geçerli bir adres yaz ya da boş bırak.")).toBeVisible();
  await expect(url).toBeFocused();
  expect(calls.settingsPatch).toEqual([]);

  await url.fill("https://aroma.test/kvkk");
  await form.getByLabel("Seçim kayıtlarının saklama süresi (ay)").fill("36");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await expect(form.getByRole("alert")).toHaveText("Bu ayarı değiştirme yetkin yok.");
  expect(calls.settingsPatch).toEqual([
    { kvkk_url: "https://aroma.test/kvkk", selection_retention_months: 36 },
  ]);
});

test("değişiklik kaydı: kim, ne zaman, ne değişti; kişi adları okunur; daha eski kayıtlar", async ({
  page,
}) => {
  const calls = await mockSettings(page);
  await page.goto("/ayarlar?ay=2026-12");
  const log = page.getByRole("list", { name: "Değişiklik kaydı" });
  const items = log.locator(":scope > li");
  await expect(items).toHaveCount(20);
  await expect(items.nth(0)).toContainText("Genel ayarlar değişti");
  await expect(items.nth(0)).toContainText("Ayşe Admin · 4 Ara 2026 10:30");
  await expect(items.nth(0).getByRole("listitem")).toHaveText(
    "Varsayılan kapanış saati: 10:00 → , yeni değer: 10:30",
  );
  await expect(items.nth(1)).toContainText("Serap Aksoy, Nova Yazılım firmasına yetkili olarak eklendi");
  // Kaldırılmış kişinin adı kaydın kendisinden
  await expect(items.nth(2)).toContainText("Eski Yetkili artık panele giremiyor");
  await expect(items.nth(3)).toContainText("19 Aralık 2026 Cumartesi servise açıldı");
  await expect(items.nth(3)).toContainText("Not: — → , yeni değer: Telafi");
  // Yapan yoksa (bakım) Sistem
  await expect(items.nth(4)).toContainText("Aksoy Lojistik firma ayarları değişti");
  await expect(items.nth(4)).toContainText("Sistem · 4 Ara 2026 00:00");
  await expect(items.nth(4)).toContainText("Kontenjan: 10 → , yeni değer: 12");

  await page.getByRole("button", { name: "Daha eski kayıtlar" }).click();
  await expect(items).toHaveCount(22);
  await expect(page.getByRole("button", { name: "Daha eski kayıtlar" })).toHaveCount(0);
  expect(calls.audit.at(-1)).toContain("id=lt.3");

  // Ekran okuyucu: kayıt listesi ve değişiklik satırı
  await expect(items.nth(0)).toMatchAriaSnapshot(`
    - listitem:
      - paragraph: Genel ayarlar değişti
      - paragraph: Ayşe Admin · 4 Ara 2026 10:30
      - list:
        - listitem: "Varsayılan kapanış saati: 10:00 , yeni değer: 10:30"
  `);
});

test("değişiklik kaydı yüklenemezse ayarlar yine kullanılır", async ({ page }) => {
  await mockSettings(page, { auditFails: true });
  await page.goto("/ayarlar?ay=2026-12");
  await expect(page.getByRole("alert").filter({ hasText: "Kayıt yüklenemedi." })).toBeVisible();
  await expect(day(page, "14 Aralık Pazartesi")).toBeEnabled();
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockSettings(page);
  await page.goto("/ayarlar?ay=2026-12");
  await expect(day(page, "19 Aralık Cumartesi")).toBeVisible();
  await expect(page.getByRole("list", { name: "Değişiklik kaydı" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("ayarlar.png"), fullPage: true, animations: "disabled" });
});
