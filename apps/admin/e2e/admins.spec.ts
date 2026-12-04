import { axe, axeSummary, hasHorizontalScroll } from "@cma/ui/e2e/axe";
import type { Page } from "@playwright/test";
import { PEOPLE, SUPABASE, expect, signInAs, test } from "./fixtures.ts";

// Yöneticiler ekranı (#70). Supabase taklidi testin kendi kayıtlarıyla (sonra kaydedilen önce eşleşir).
// Sözleşme: docs/plans/2026-12-04-yonetici-yonetimi.md › Ekran sözleşmesi (veri PR'ı #72).

const F = {
  aksoy: "00000000-0000-0000-0000-00000000f001",
  bereket: "00000000-0000-0000-0000-00000000f002",
  nova: "00000000-0000-0000-0000-00000000f003",
};
const FIRMS = [
  { id: F.aksoy, name: "Aksoy Lojistik" },
  { id: F.bereket, name: "Bereket Tekstil" },
  { id: F.nova, name: "Nova Yazılım" },
];
const U = {
  ayse: PEOPLE.admin.id,
  mert: "00000000-0000-0000-0000-0000000000a2",
  serap: "00000000-0000-0000-0000-0000000000b2",
  kerem: "00000000-0000-0000-0000-0000000000b3",
  hulya: "00000000-0000-0000-0000-0000000000b4",
  yeni: "00000000-0000-0000-0000-0000000000d1",
};

type AdminRow = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: "catering_admin" | "firm_admin";
  firm_ids: string[];
  created_at: string;
  last_sign_in_at: string | null;
  pending: boolean;
};

const person = (
  user_id: string,
  full_name: string,
  email: string,
  role: AdminRow["role"],
  firm_ids: string[],
  last_sign_in_at: string | null,
): AdminRow => ({
  user_id,
  email,
  full_name,
  role,
  firm_ids,
  created_at: "2026-11-01T08:00:00Z",
  last_sign_in_at,
  pending: last_sign_in_at === null,
});

/** Sunucunun sırası: rol, sonra ad. */
const USERS = (): AdminRow[] => [
  person(U.ayse, "Ayşe Admin", "admin@test.local", "catering_admin", [], "2026-12-04T07:30:00Z"),
  person(U.mert, "Mert Şef", "mert@aroma.test", "catering_admin", [], "2026-12-01T09:05:00Z"),
  person(U.hulya, "Hülya Er", "hulya@bereket.test", "firm_admin", [F.bereket], "2026-11-30T06:00:00Z"),
  person(U.kerem, "Kerem Tan", "kerem@nova.test", "firm_admin", [F.nova], null),
  person(U.serap, "Serap Aksoy", "serap@aksoy.test", "firm_admin", [F.aksoy, F.nova], "2026-12-02T12:15:00Z"),
];

type Reply = { status?: number; json?: unknown };
const pgError = (hint: string, message = "x"): Reply => ({
  status: 400,
  json: { code: "P0001", message, details: null, hint },
});

/**
 * RPC'ler ve davet fonksiyonu. `grant` / `invite`: sırayla verilecek yanıtlar. Başarılı yanıtlar
 * listeyi de günceller (yeniden yüklemede görünsün).
 */
async function mockAdmins(
  page: Page,
  opts: {
    users?: (u: AdminRow[]) => AdminRow[];
    grant?: Reply[];
    invite?: Reply[];
    revoke?: Reply;
    remove?: Reply;
    list?: Reply;
  } = {},
) {
  let users = (opts.users ?? ((u) => u))(USERS());
  const grants = [...(opts.grant ?? [])];
  const invites = [...(opts.invite ?? [])];
  const rpc: { fn: string; body: Record<string, unknown> }[] = [];
  const inviteBodies: unknown[] = [];

  await page.route(`${SUPABASE}/rest/v1/firms*`, (route) => route.fulfill({ json: FIRMS }));
  await page.route(`${SUPABASE}/rest/v1/rpc/*`, async (route) => {
    const req = route.request();
    const fn = new URL(req.url()).pathname.split("/").pop() ?? "";
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    rpc.push({ fn, body });
    if (req.method() !== "POST") return route.fulfill({ status: 405, body: "" });
    if (fn === "admin_users")
      return route.fulfill({ status: opts.list?.status ?? 200, json: opts.list?.json ?? users });
    if (fn === "grant_admin") {
      const r = grants.shift() ?? { json: { status: "invite_required" } };
      const res = r.json as { status?: string; user_id?: string } | undefined;
      if (!r.status && res?.user_id) {
        const firm = body.p_firm_id as string | undefined;
        const known = users.find((u) => u.user_id === res.user_id);
        if (known && firm) known.firm_ids = [...known.firm_ids, firm];
        if (!known) {
          users = [
            ...users,
            person(
              res.user_id,
              body.p_full_name as string,
              body.p_email as string,
              body.p_role as AdminRow["role"],
              firm ? [firm] : [],
              "2026-10-01T10:00:00Z",
            ),
          ];
        }
      }
      return route.fulfill({ status: r.status ?? 200, json: r.json });
    }
    if (fn === "revoke_firm_admin") {
      const r = opts.revoke ?? { status: 204 };
      return r.json
        ? route.fulfill({ status: r.status, json: r.json })
        : route.fulfill({ status: 204, body: "" });
    }
    if (fn === "remove_admin") {
      const r = opts.remove ?? { status: 204 };
      return r.json
        ? route.fulfill({ status: r.status, json: r.json })
        : route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 404, json: { message: "yok" } });
  });
  await page.route(`${SUPABASE}/functions/v1/invite-user`, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const body = req.postDataJSON() as {
      email: string;
      full_name: string;
      role: AdminRow["role"];
      firm_id?: string;
    };
    inviteBodies.push(body);
    const r = invites.shift() ?? { status: 201, json: { user_id: U.yeni } };
    if ((r.status ?? 201) === 201) {
      users = [
        ...users,
        person(U.yeni, body.full_name, body.email, body.role, body.firm_id ? [body.firm_id] : [], null),
      ];
    }
    return route.fulfill({ status: r.status ?? 201, json: r.json });
  });
  return {
    calls: (fn: string) => rpc.filter((c) => c.fn === fn).map((c) => c.body),
    invites: inviteBodies,
  };
}

const row = (page: Page, name: string) =>
  page.getByRole("region").getByRole("button", { name: new RegExp(`^${name}`) });

const firmTab = (page: Page) => page.getByRole("radio", { name: "Firma yetkilileri" }).check();

test.beforeEach(async ({ page }) => {
  // Testler Türkçe metinlerle yazıldı; tarayıcı dili ne olursa olsun tr
  await page.addInitScript(() => localStorage.setItem("cma.locale", "tr"));
  await signInAs(page, "admin");
});

test("iki sekme: durum ve firma çipleriyle liste; erişilebilir, yatay kaydırma yok", async ({ page }) => {
  await mockAdmins(page);
  await page.goto("/yoneticiler");
  await expect(page.getByRole("heading", { level: 1, name: "Yöneticiler" })).toBeVisible();

  const catering = page.getByRole("region", { name: "Catering yöneticileri" });
  await expect(catering.getByRole("listitem")).toHaveCount(2);
  await expect(catering).toContainText("2 kişi");
  await expect(row(page, "Ayşe Admin")).toContainText("Sen");
  // Son giriş tenant saat diliminde (Europe/Istanbul, UTC+3)
  await expect(row(page, "Ayşe Admin")).toContainText("Son giriş: 4 Ara 2026 10:30");
  await expect(row(page, "Mert Şef")).toContainText("Son giriş: 1 Ara 2026 12:05");
  await expect(page.getByRole("button", { name: "Yönetici ekle" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);

  await firmTab(page);
  const firm = page.getByRole("region", { name: "Firma yetkilileri" });
  await expect(firm.getByRole("listitem")).toHaveCount(3);
  await expect(row(page, "Serap Aksoy")).toContainText("Aksoy Lojistik");
  await expect(row(page, "Serap Aksoy")).toContainText("Nova Yazılım");
  await expect(row(page, "Kerem Tan")).toContainText("Davet bekliyor");
  await expect(row(page, "Kerem Tan")).not.toContainText("Son giriş");
  await expect(page.getByRole("button", { name: "Yetkili ekle" })).toBeVisible();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test("hesabı olmayan kişi davet edilir; sonuç duyurulur, odak 'Yönetici ekle'ye döner", async ({ page }) => {
  const m = await mockAdmins(page, { grant: [{ json: { status: "invite_required" } }] });
  await page.goto("/yoneticiler");
  const add = page.getByRole("button", { name: "Yönetici ekle" });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Catering yöneticisi ekle" });
  await expect(dialog.getByLabel("E-posta")).toBeFocused();
  await dialog.getByLabel("E-posta").fill(" Yeni@Aroma.test ");
  await dialog.getByLabel("Ad soyad").fill("Yeni Yönetici");
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: "Davet gönderildi: yeni@aroma.test." }),
  ).toBeVisible();
  await expect(add).toBeFocused();
  expect(m.calls("grant_admin")).toEqual([
    { p_email: "yeni@aroma.test", p_role: "catering_admin", p_full_name: "Yeni Yönetici" },
  ]);
  expect(m.invites).toEqual([
    { email: "yeni@aroma.test", full_name: "Yeni Yönetici", role: "catering_admin", locale: "tr" },
  ]);
  // Liste yenilendi: yeni kişi davet bekliyor
  await expect(row(page, "Yeni Yönetici")).toContainText("Davet bekliyor");
});

test("hesabı olan firma yetkilisi firmaya bağlanır (linked); davet gönderilmez", async ({ page }) => {
  const m = await mockAdmins(page, { grant: [{ json: { status: "linked", user_id: U.kerem } }] });
  // Firma filtresiyle açılan ekranda (#15 firma detayından) firma önceden seçili
  await page.goto(`/yoneticiler?firma=${F.bereket}`);
  await page.getByRole("button", { name: "Yetkili ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Firma yetkilisi ekle" });
  await expect(dialog.getByRole("combobox", { name: "Firma" })).toHaveValue(F.bereket);
  await dialog.getByLabel("E-posta").fill("kerem@nova.test");
  await dialog.getByLabel("Ad soyad").fill("Kerem Tan");
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();

  await expect(
    page.getByRole("status").filter({
      hasText:
        "Kerem Tan hesabı zaten vardı; Bereket Tekstil firmasına eklendi. Davet e-postası gönderilmedi.",
    }),
  ).toBeVisible();
  expect(m.calls("grant_admin")).toEqual([
    { p_email: "kerem@nova.test", p_role: "firm_admin", p_firm_id: F.bereket, p_full_name: "Kerem Tan" },
  ]);
  expect(m.invites).toEqual([]);
  await expect(page.getByRole("region", { name: "Firma yetkilileri" }).getByRole("listitem")).toHaveCount(2);
  await expect(row(page, "Kerem Tan")).toContainText("Bereket Tekstil");
});

test("yetkisi kaldırılmış hesap yeniden açılır (restored); davet gönderilmez", async ({ page }) => {
  const m = await mockAdmins(page, { grant: [{ json: { status: "restored", user_id: U.yeni } }] });
  await page.goto("/yoneticiler");
  await page.getByRole("button", { name: "Yönetici ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Catering yöneticisi ekle" });
  await dialog.getByLabel("E-posta").fill("eski@aroma.test");
  await dialog.getByLabel("Ad soyad").fill("Eski Yönetici");
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Eski Yönetici hesabı zaten vardı; yetkisi yeniden açıldı." }),
  ).toBeVisible();
  expect(m.invites).toEqual([]);
  expect(m.calls("grant_admin")).toHaveLength(1);
});

test("davet 409 user_exists dönerse grant_admin bir kez daha denenir", async ({ page }) => {
  const m = await mockAdmins(page, {
    grant: [{ json: { status: "invite_required" } }, { json: { status: "linked", user_id: U.hulya } }],
    invite: [{ status: 409, json: { error: "user_exists" } }],
  });
  await page.goto(`/yoneticiler?firma=${F.aksoy}`);
  await page.getByRole("button", { name: "Yetkili ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Firma yetkilisi ekle" });
  await dialog.getByLabel("E-posta").fill("hulya@bereket.test");
  await dialog.getByLabel("Ad soyad").fill("Hülya Er");
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Hülya Er hesabı zaten vardı; Aksoy Lojistik firmasına eklendi." }),
  ).toBeVisible();
  const grant = {
    p_email: "hulya@bereket.test",
    p_role: "firm_admin",
    p_firm_id: F.aksoy,
    p_full_name: "Hülya Er",
  };
  expect(m.calls("grant_admin")).toEqual([grant, grant]);
  expect(m.invites).toEqual([
    {
      email: "hulya@bereket.test",
      full_name: "Hülya Er",
      role: "firm_admin",
      firm_id: F.aksoy,
      locale: "tr",
    },
  ]);
});

test("form doğrulaması ve sunucu hatası sözlükten; panel açık kalır", async ({ page }) => {
  const m = await mockAdmins(page, { grant: [pgError("role_conflict", "Kişi firma yetkilisi")] });
  await page.goto("/yoneticiler");
  await page.getByRole("button", { name: "Yönetici ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Catering yöneticisi ekle" });
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(dialog.getByText("Geçerli bir e-posta adresi yaz.")).toBeVisible();
  await expect(dialog.getByText("Ad soyad 2–120 karakter olmalı.")).toBeVisible();
  await expect(dialog.getByLabel("E-posta")).toBeFocused();
  await expect(dialog.getByLabel("E-posta")).toHaveAttribute("aria-invalid", "true");
  expect(m.calls("grant_admin")).toEqual([]);

  await dialog.getByLabel("E-posta").fill("serap@aksoy.test");
  await dialog.getByLabel("Ad soyad").fill("Serap Aksoy");
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Bu kişi firma yetkilisi. Catering yöneticisi yapmak için önce yetkisini kaldır, sonra yeniden ekle.",
  );
  await expect(dialog).toBeVisible();
  expect(m.invites).toEqual([]);
});

test("firmadan çıkarma: onay; vazgeçince ve onaydan sonra odak, duyuru", async ({ page }) => {
  const m = await mockAdmins(page);
  await page.goto("/yoneticiler");
  await firmTab(page);
  await row(page, "Serap Aksoy").click();
  const panel = page.getByRole("dialog", { name: "Serap Aksoy" });
  const firms = panel.getByRole("region", { name: "Firmaları" }).getByRole("listitem");
  await expect(firms).toHaveText([/Aksoy Lojistik/, /Nova Yazılım/]);
  expect(axeSummary(await axe(page))).toEqual([]);

  const revoke = panel.getByRole("button", { name: "Aksoy Lojistik firmasından çıkar" });
  await revoke.click();
  const confirm = page.getByRole("dialog", { name: "Firmadan çıkarılsın mı?" });
  await expect(confirm).toContainText("Serap Aksoy, Aksoy Lojistik firmasının çalışanlarını ve mutabakatını");
  await expect(confirm.getByRole("button", { name: "Vazgeç" })).toBeFocused();
  expect(axeSummary(await axe(page))).toEqual([]);
  expect(await hasHorizontalScroll(page)).toBe(false);
  await confirm.getByRole("button", { name: "Vazgeç" }).click();
  await expect(confirm).toBeHidden();
  await expect(revoke).toBeFocused();
  expect(m.calls("revoke_firm_admin")).toEqual([]);

  await revoke.click();
  await confirm.getByRole("button", { name: "Firmadan çıkar" }).click();
  await expect(confirm).toBeHidden();
  await expect(panel.getByRole("status")).toHaveText("Serap Aksoy, Aksoy Lojistik firmasından çıkarıldı.");
  await expect(firms).toHaveText([/Nova Yazılım/]);
  // Tetikleyen "Çıkar" düğmesi kalktı: odak "Firmaları" başlığında
  await expect(panel.getByRole("heading", { name: "Firmaları" })).toBeFocused();
  expect(m.calls("revoke_firm_admin")).toEqual([{ p_user_id: U.serap, p_firm_id: F.aksoy }]);

  await panel.getByRole("button", { name: "Kapat" }).click();
  await expect(row(page, "Serap Aksoy")).toBeFocused();
  await expect(row(page, "Serap Aksoy")).not.toContainText("Aksoy Lojistik");
});

test("kişi detayı: başka firmaya ekleme davet göndermez", async ({ page }) => {
  const m = await mockAdmins(page, { grant: [{ json: { status: "linked", user_id: U.serap } }] });
  await page.goto("/yoneticiler");
  await firmTab(page);
  await row(page, "Serap Aksoy").click();
  const panel = page.getByRole("dialog", { name: "Serap Aksoy" });
  const select = panel.getByRole("combobox", { name: "Firmaya ekle" });
  // Zaten bağlı olduğu firmalar seçenekte yok
  await expect(select.getByRole("option")).toHaveText(["Firma seç", "Bereket Tekstil"]);
  await select.selectOption({ label: "Bereket Tekstil" });
  await panel.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Serap Aksoy, Bereket Tekstil firmasına eklendi.");
  await expect(panel.getByRole("region", { name: "Firmaları" }).getByRole("listitem")).toHaveCount(3);
  await expect(panel.getByText("Bütün firmalarda yetkili.")).toBeVisible();
  expect(m.calls("grant_admin")).toEqual([
    { p_email: "serap@aksoy.test", p_role: "firm_admin", p_firm_id: F.bereket },
  ]);
  expect(m.invites).toEqual([]);
});

test("yetki kaldırma: onaydan sonra satır kalkar, duyurulur, odak liste başlığına gider", async ({
  page,
}) => {
  const m = await mockAdmins(page);
  await page.goto("/yoneticiler");
  await row(page, "Mert Şef").click();
  const panel = page.getByRole("dialog", { name: "Mert Şef" });
  await expect(panel.getByText("Hesap silinmez; aynı e-postayla yeniden eklenebilir.")).toBeVisible();
  await panel.getByRole("button", { name: "Yetkiyi kaldır" }).click();
  const confirm = page.getByRole("dialog", { name: "Yetki kaldırılsın mı?" });
  await expect(confirm).toContainText("Mert Şef panele giremez");
  await confirm.getByRole("button", { name: "Yetkiyi kaldır" }).click();

  await expect(confirm).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Mert Şef artık panele giremez." })).toBeVisible();
  await expect(page.getByRole("region", { name: "Catering yöneticileri" }).getByRole("listitem")).toHaveCount(
    1,
  );
  await expect(page.getByRole("heading", { level: 2, name: "Catering yöneticileri" })).toBeFocused();
  expect(m.calls("remove_admin")).toEqual([{ p_user_id: U.mert }]);
});

test("kendi satırında kaldırma yok; son yönetici hatası sözlükten gösterilir", async ({ page }) => {
  const m = await mockAdmins(page, {
    remove: pgError("last_catering_admin", "Son catering yöneticisi kaldırılamaz"),
  });
  await page.goto("/yoneticiler");
  await row(page, "Ayşe Admin").click();
  const self = page.getByRole("dialog", { name: "Ayşe Admin" });
  await expect(self.getByText("Kendi yetkini kaldıramazsın.")).toBeVisible();
  await expect(self.getByRole("button", { name: "Yetkiyi kaldır" })).toHaveCount(0);
  await self.getByRole("button", { name: "Kapat" }).click();

  // Sunucu reddederse (ör. eşzamanlı başka bir kaldırma) metin sözlükten, pencere açık kalır
  await row(page, "Mert Şef").click();
  await page
    .getByRole("dialog", { name: "Mert Şef" })
    .getByRole("button", { name: "Yetkiyi kaldır" })
    .click();
  const confirm = page.getByRole("dialog", { name: "Yetki kaldırılsın mı?" });
  await confirm.getByRole("button", { name: "Yetkiyi kaldır" }).click();
  await expect(confirm.getByRole("alert")).toHaveText(
    "Son catering yöneticisi kaldırılamaz. Önce başka bir yönetici ekle.",
  );
  await expect(confirm).toBeVisible();
  expect(m.calls("remove_admin")).toEqual([{ p_user_id: U.mert }]);
  await confirm.getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.getByRole("dialog", { name: "Mert Şef" })).toBeVisible();
});

test("son catering yöneticisinde kaldırma düğmesi kapalı", async ({ page }) => {
  // Liste tek catering yöneticisi gösteriyorsa (ör. eski veri) arayüz kaldırmayı açmaz
  await mockAdmins(page, { users: (u) => u.filter((x) => x.user_id !== U.ayse) });
  await page.goto("/yoneticiler");
  await row(page, "Mert Şef").click();
  const panel = page.getByRole("dialog", { name: "Mert Şef" });
  const remove = panel.getByRole("button", { name: "Yetkiyi kaldır" });
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAccessibleDescription(
    "Son catering yöneticisi kaldırılamaz. Önce başka bir yönetici ekle.",
  );
});

test("firma filtresi ?firma=: o firmanın yetkilileri; filtre adreste", async ({ page }) => {
  await mockAdmins(page);
  await page.goto(`/yoneticiler?firma=${F.nova}`);
  const region = page.getByRole("region", { name: "Firma yetkilileri" });
  await expect(region.getByRole("listitem")).toHaveCount(2);
  await expect(region).toContainText("Serap Aksoy");
  await expect(region).toContainText("Kerem Tan");
  await expect(region).not.toContainText("Hülya Er");
  const filter = page.getByRole("combobox", { name: "Firma" });
  await expect(filter).toHaveValue(F.nova);

  await filter.selectOption({ label: "Bereket Tekstil" });
  await expect(page).toHaveURL(new RegExp(`/yoneticiler\\?firma=${F.bereket}$`));
  await expect(region.getByRole("listitem")).toHaveText([/Hülya Er/]);

  await filter.selectOption({ label: "Tüm firmalar" });
  await expect(page).toHaveURL(/\/yoneticiler$/);
  await expect(region.getByRole("listitem")).toHaveCount(3);

  // Bilinmeyen firma: filtre uygulanmaz
  await page.goto("/yoneticiler?firma=00000000-0000-0000-0000-0000000000ff");
  await expect(page.getByRole("region", { name: "Firma yetkilileri" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("combobox", { name: "Firma" })).toHaveValue("");
});

test("liste yüklenemezse hata ve tekrar dene", async ({ page }) => {
  await mockAdmins(page, { list: { status: 500, json: { message: "hata" } } });
  await page.goto("/yoneticiler");
  await expect(page.getByRole("alert")).toHaveText("Liste yüklenemedi.");
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
});

test("firma yetkilisi bölümü görmez; adreste 403 ve liste istenmez", async ({ page }) => {
  const m = await mockAdmins(page);
  await signInAs(page, "yetkili");
  await page.goto("/yoneticiler");
  await expect(page.getByRole("heading", { name: "Bu sayfaya erişimin yok" })).toBeVisible();
  expect(m.calls("admin_users")).toEqual([]);
});

test("ekran görüntüleri (gözle kontrol için)", async ({ page }, info) => {
  await mockAdmins(page);
  await page.goto("/yoneticiler");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(row(page, "Mert Şef")).toBeVisible();
  await page.screenshot({ path: info.outputPath("catering.png"), fullPage: true, animations: "disabled" });
  await firmTab(page);
  await expect(row(page, "Serap Aksoy")).toBeVisible();
  await page.screenshot({ path: info.outputPath("firma.png"), fullPage: true, animations: "disabled" });
  await row(page, "Serap Aksoy").click();
  await expect(page.getByRole("dialog", { name: "Serap Aksoy" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("detay.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Nova Yazılım firmasından çıkar" }).click();
  await expect(page.getByRole("dialog", { name: "Firmadan çıkarılsın mı?" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("onay.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Yetkili ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Firma yetkilisi ekle" });
  await dialog.getByRole("button", { name: "Ekle", exact: true }).click();
  await expect(dialog.getByText("Bir firma seç.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("ekle.png"), animations: "disabled" });
});
