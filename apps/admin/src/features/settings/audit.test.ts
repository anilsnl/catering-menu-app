import { describe, expect, it } from "vitest";
import { actorName, buildLookups, describeEntry, type AuditEntry, type AuditFormat } from "./audit.ts";

/** Sahte biçimleyici: anahtar ve parametreler okunur biçimde döner. */
const fmt: AuditFormat = {
  t: (key, params) => {
    const k = key.replace("admin.settings.audit.", "");
    return params && Object.keys(params).length
      ? `${k}(${Object.entries(params)
          .map(([p, v]) => `${p}=${String(v)}`)
          .join(",")})`
      : k;
  },
  date: (iso) => `tarih:${iso}`,
  weekdays: (days) => days.map((d) => `g${d}`).join("+"),
};

const U = {
  ayse: "00000000-0000-0000-0000-0000000000a1",
  serap: "00000000-0000-0000-0000-0000000000b2",
  eski: "00000000-0000-0000-0000-0000000000b9",
  bilinmeyen: "00000000-0000-0000-0000-0000000000ff",
};
const F = { aksoy: "00000000-0000-0000-0000-00000000f001", nova: "00000000-0000-0000-0000-00000000f003" };
const P = { std: "00000000-0000-0000-0000-00000000a001", eko: "00000000-0000-0000-0000-00000000a002" };

let seq = 0;
const entry = (
  e: Partial<AuditEntry> & Pick<AuditEntry, "table_name" | "action" | "changes">,
): AuditEntry => ({
  id: ++seq,
  at: "2026-12-04T07:30:00Z",
  actor: U.ayse,
  row_key: null,
  ...e,
});

const ENTRIES: AuditEntry[] = [
  // Kaldırılmış yetkili: adı yalnızca kaydın kendisinde
  entry({
    table_name: "profiles",
    action: "delete",
    row_key: U.eski,
    changes: { role: { old: "firm_admin", new: null }, full_name: { old: "Eski Yetkili", new: null } },
  }),
  entry({
    table_name: "firms",
    action: "update",
    row_key: F.nova,
    changes: { name: { old: "Nova", new: "Nova Yazılım" } },
  }),
];

const lookups = buildLookups({
  users: [
    { user_id: U.ayse, full_name: "Ayşe Admin", email: "admin@test.local" },
    { user_id: U.serap, full_name: "  ", email: "serap@aksoy.test" },
  ],
  firms: [{ id: F.aksoy, name: "Aksoy Lojistik" }],
  packages: [
    { id: P.std, name: "Standart" },
    { id: P.eko, name: "Ekonomik" },
  ],
  entries: ENTRIES,
});

describe("kişi ve firma adları", () => {
  it("yöneticiler listesinden; ad boşsa e-posta", () => {
    expect(lookups.people.get(U.ayse)).toBe("Ayşe Admin");
    expect(lookups.people.get(U.serap)).toBe("serap@aksoy.test");
  });

  it("kaldırılmış kişi ve yeniden adlandırılmış firma kaydın kendisinden", () => {
    expect(lookups.people.get(U.eski)).toBe("Eski Yetkili");
    expect(lookups.firms.get(F.nova)).toBe("Nova Yazılım");
  });

  it("yapan: kişi adı, bilinmiyorsa 'bilinmeyen', boşsa sistem", () => {
    expect(actorName(ENTRIES[0]!, lookups, fmt)).toBe("Ayşe Admin");
    expect(actorName({ ...ENTRIES[0]!, actor: null }, lookups, fmt)).toBe("system");
    expect(actorName({ ...ENTRIES[0]!, actor: U.bilinmeyen }, lookups, fmt)).toBe("unknownPerson");
  });
});

describe("kayıt → cümle ve alanlar", () => {
  const d = (e: Parameters<typeof entry>[0]) => describeEntry(entry(e), lookups, fmt);

  it("genel ayarlar: her kolon etiketli ve biçimli", () => {
    expect(
      d({
        table_name: "tenant_settings",
        action: "update",
        row_key: "true",
        changes: {
          default_cutoff_time: { old: "10:30:00", new: "11:00:00" },
          default_workdays: { old: [1, 2, 3, 4, 5], new: [1, 2, 3, 4, 5, 6] },
          login_lock_minutes: { old: 15, new: 30 },
          selection_retention_months: { old: 24, new: 36 },
          kvkk_url: { old: null, new: "https://aroma.test/kvkk" },
        },
      }),
    ).toEqual({
      summary: "summary.tenantSettings",
      fields: [
        { label: "field.default_cutoff_time", from: "10:30", to: "11:00" },
        { label: "field.default_workdays", from: "g1+g2+g3+g4+g5", to: "g1+g2+g3+g4+g5+g6" },
        { label: "field.login_lock_minutes", from: "minutes(count=15)", to: "minutes(count=30)" },
        { label: "field.selection_retention_months", from: "months(count=24)", to: "months(count=36)" },
        { label: "field.kvkk_url", from: "empty", to: "https://aroma.test/kvkk" },
      ],
    });
  });

  it("servis günü: açma, kapatma, not, varsayılana dönüş", () => {
    expect(
      d({
        table_name: "service_days",
        action: "insert",
        row_key: "2026-12-19",
        changes: {
          day: { old: null, new: "2026-12-19" },
          is_open: { old: null, new: true },
          note: { old: null, new: "Telafi" },
        },
      }),
    ).toEqual({
      summary: "summary.dayOpened(date=tarih:2026-12-19)",
      fields: [{ label: "field.note", from: "empty", to: "Telafi" }],
    });
    expect(
      d({
        table_name: "service_days",
        action: "update",
        row_key: "2026-12-24",
        changes: { is_open: { old: true, new: false } },
      }).summary,
    ).toBe("summary.dayClosed(date=tarih:2026-12-24)");
    expect(
      d({
        table_name: "service_days",
        action: "update",
        row_key: "2026-12-24",
        changes: { note: { old: null, new: "Arife" } },
      }),
    ).toEqual({
      summary: "summary.dayNote(date=tarih:2026-12-24)",
      fields: [{ label: "field.note", from: "empty", to: "Arife" }],
    });
    expect(
      d({
        table_name: "service_days",
        action: "delete",
        row_key: "2026-12-19",
        changes: { day: { old: "2026-12-19", new: null }, is_open: { old: true, new: null } },
      }),
    ).toEqual({ summary: "summary.dayReset(date=tarih:2026-12-19)", fields: [] });
  });

  it("firma: ad, paket, kapanış (boş = varsayılan), durum", () => {
    expect(
      d({
        table_name: "firms",
        action: "update",
        row_key: F.aksoy,
        changes: {
          package_id: { old: P.std, new: P.eko },
          cutoff_time: { old: null, new: "10:00:00" },
          is_active: { old: true, new: false },
          quota: { old: 10, new: 12 },
        },
      }),
    ).toEqual({
      summary: "summary.firm(firm=Aksoy Lojistik)",
      fields: [
        { label: "field.package_id", from: "Standart", to: "Ekonomik" },
        { label: "field.cutoff_time", from: "defaultCutoff", to: "10:00" },
        { label: "field.is_active", from: "active", to: "inactive" },
        { label: "field.quota", from: "10", to: "12" },
      ],
    });
  });

  it("yönetici ekleme, kaldırma ve rol değişikliği okunur cümle", () => {
    expect(
      d({
        table_name: "profiles",
        action: "insert",
        row_key: U.serap,
        changes: { role: { old: null, new: "firm_admin" }, full_name: { old: null, new: "Serap Aksoy" } },
      }),
    ).toEqual({
      summary: "summary.adminAdded(name=serap@aksoy.test,role=admin.role.firm_admin)",
      fields: [],
    });
    expect(
      d({
        table_name: "profiles",
        action: "delete",
        row_key: U.eski,
        changes: { role: { old: "firm_admin", new: null } },
      }).summary,
    ).toBe("summary.adminRemoved(name=Eski Yetkili)");
    expect(
      d({
        table_name: "profiles",
        action: "update",
        row_key: U.serap,
        changes: { full_name: { old: "Serap", new: "Serap Aksoy" } },
      }),
    ).toEqual({
      summary: "summary.adminChanged(name=serap@aksoy.test)",
      fields: [{ label: "field.full_name", from: "Serap", to: "Serap Aksoy" }],
    });
  });

  it("firma bağı: kim, hangi firmaya eklendi ya da çıkarıldı", () => {
    expect(
      d({
        table_name: "firm_admins",
        action: "insert",
        row_key: U.serap,
        changes: { firm_id: { old: null, new: F.nova } },
      }).summary,
    ).toBe("summary.firmLinked(name=serap@aksoy.test,firm=Nova Yazılım)");
    expect(
      d({
        table_name: "firm_admins",
        action: "delete",
        row_key: U.bilinmeyen,
        changes: { firm_id: { old: F.aksoy, new: null } },
      }).summary,
    ).toBe("summary.firmUnlinked(name=unknownPerson,firm=Aksoy Lojistik)");
  });

  it("bilinmeyen tablo ve kolon ham gösterilir", () => {
    expect(
      d({
        table_name: "x_table",
        action: "update",
        row_key: "1",
        changes: { foo: { old: { a: 1 }, new: "b" } },
      }),
    ).toEqual({
      summary: "summary.generic(table=x_table)",
      fields: [{ label: "foo", from: '{"a":1}', to: "b" }],
    });
  });
});
