import { describe, expect, it } from "vitest";
import {
  conflictsById,
  errorKey,
  filterEmployees,
  lastSelection,
  loginKey,
  maskedPhone,
  matchesSearch,
  normalizeName,
  quotaState,
  sortEmployees,
  validateEmployeeForm,
  type Employee,
} from "./logic.ts";

const emp = (over: Partial<Employee>): Employee => ({
  id: "e1",
  firm_id: "f1",
  first_name: "Ayşe",
  last_name: "Yılmaz",
  phone_last4: "4521",
  is_active: true,
  anonymized_at: null,
  created_at: "2026-12-01T08:00:00Z",
  ...over,
});

describe("normalizeName (veritabanındaki normalize_name ile aynı)", () => {
  it("Türkçe karakterleri ve büyük/küçük harfi eşitler, boşlukları sadeleştirir", () => {
    expect(normalizeName("  Çağlayan   ışık ")).toBe("CAGLAYAN ISIK");
    expect(normalizeName("İSMAİL")).toBe(normalizeName("ismail"));
    expect(normalizeName("ŞÜKRÜ Öz")).toBe("SUKRU OZ");
    expect(normalizeName("Kaya")).toBe(normalizeName(" KAYA "));
  });
});

describe("arama", () => {
  it("Türkçe karakter ve büyük/küçük harf duyarsız; ad, soyad ve son 4 hane", () => {
    const e = emp({ first_name: "Şükrü", last_name: "Çelik", phone_last4: "0873" });
    expect(matchesSearch(e, "sukru")).toBe(true);
    expect(matchesSearch(e, "ÇELİK")).toBe(true);
    expect(matchesSearch(e, "celik suk")).toBe(true);
    expect(matchesSearch(e, "0873")).toBe(true);
    expect(matchesSearch(e, "87")).toBe(true);
    expect(matchesSearch(e, "kaya")).toBe(false);
    expect(matchesSearch(e, "  ")).toBe(true);
  });

  it("durum süzgeci: aktif, pasif, tümü", () => {
    const list = [emp({ id: "a" }), emp({ id: "p", is_active: false })];
    expect(filterEmployees(list, { status: "active", query: "" }).map((e) => e.id)).toEqual(["a"]);
    expect(filterEmployees(list, { status: "inactive", query: "" }).map((e) => e.id)).toEqual(["p"]);
    expect(filterEmployees(list, { status: "all", query: "" }).map((e) => e.id)).toEqual(["a", "p"]);
  });

  it("soyada, sonra ada göre Türk alfabesiyle sıralar", () => {
    const list = [
      emp({ id: "3", first_name: "Zeynep", last_name: "Çelik" }),
      emp({ id: "1", first_name: "Can", last_name: "Ak" }),
      emp({ id: "4", first_name: "Ali", last_name: "Demir" }),
      emp({ id: "2", first_name: "Burak", last_name: "Cem" }),
    ];
    expect(sortEmployees(list, "tr").map((e) => e.id)).toEqual(["1", "2", "3", "4"]);
  });
});

describe("giriş anahtarı", () => {
  it("SOYAD · son 4 hane; hane yoksa maskeli", () => {
    expect(loginKey("Yılmaz", "4521", "tr")).toBe("YILMAZ · 4521");
    expect(loginKey(" çiçek ", "", "tr")).toBe("ÇİÇEK · ••••");
    expect(loginKey("", "12", "tr")).toBe("… · ••••");
  });

  it("telefon yalnızca son 4 hane ile gösterilir", () => {
    expect(maskedPhone("4521")).toBe("•••• 45 21");
  });

  it("çakışma görünümü çalışan kimliğine eşlenir", () => {
    const map = conflictsById([
      { last_name_key: "KAYA", phone_last4: "0873", employee_ids: ["e1", "e2"] },
      { last_name_key: null, phone_last4: null, employee_ids: null },
    ]);
    expect(map.get("e1")?.employee_ids).toEqual(["e1", "e2"]);
    expect(map.get("e2")).toBe(map.get("e1"));
    expect(map.size).toBe(2);
  });
});

describe("form doğrulaması (sunucu kurallarıyla aynı)", () => {
  it("ad ve soyad 1–80, son 4 hane tam 4 rakam", () => {
    expect(validateEmployeeForm({ firstName: " Ayşe ", lastName: "Yılmaz", last4: "4521" })).toEqual({
      ok: true,
      value: { first_name: "Ayşe", last_name: "Yılmaz", phone_last4: "4521" },
    });
    expect(validateEmployeeForm({ firstName: " ", lastName: "x".repeat(81), last4: "45a1" })).toEqual({
      ok: false,
      errors: { firstName: true, lastName: true, last4: true },
    });
    expect(validateEmployeeForm({ firstName: "A", lastName: "B", last4: "123" }).ok).toBe(false);
  });
});

describe("kontenjan", () => {
  it("doluluk ve kalan yer", () => {
    expect(quotaState(184, 200)).toEqual({ full: false, remaining: 16, percent: 92 });
    expect(quotaState(10, 10)).toEqual({ full: true, remaining: 0, percent: 100 });
    expect(quotaState(0, 0)).toEqual({ full: true, remaining: 0, percent: 100 });
    expect(quotaState(3, null)).toBeNull();
  });
});

describe("hata eşleme", () => {
  it("Postgres ipucu ve kodu sözlük anahtarına", () => {
    expect(errorKey({ hint: "quota_exceeded", code: "P0001" })).toBe("admin.employees.errors.quota_exceeded");
    expect(errorKey({ code: "42501" })).toBe("admin.employees.errors.forbidden");
    expect(errorKey({ code: "23514" })).toBe("admin.employees.errors.invalid");
    expect(errorKey(new TypeError("Failed to fetch"))).toBe("admin.employees.errors.generic");
  });
});

describe("son seçim (tenant saat dilimi)", () => {
  const now = new Date("2026-12-04T09:00:00Z"); // İstanbul 12:00
  const tz = "Europe/Istanbul";
  it("bugün, dün, daha önce, hiç", () => {
    expect(lastSelection("2026-12-04T06:12:00Z", now, tz)).toEqual({ kind: "today" });
    expect(lastSelection("2026-12-03T21:30:00Z", now, tz)).toEqual({ kind: "today" }); // İstanbul 00:30
    expect(lastSelection("2026-12-03T20:59:00Z", now, tz)).toEqual({ kind: "yesterday" });
    expect(lastSelection("2026-11-30T10:00:00Z", now, tz)).toEqual({ kind: "earlier" });
    expect(lastSelection(undefined, now, tz)).toEqual({ kind: "never" });
  });
});
