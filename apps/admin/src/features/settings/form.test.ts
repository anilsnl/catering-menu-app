import { describe, expect, it } from "vitest";
import {
  defaultsDraft,
  hhmm,
  privacyDraft,
  sortedDays,
  validateDefaults,
  validatePrivacy,
  type Settings,
} from "./form.ts";

const S: Settings = {
  default_cutoff_time: "10:30:00",
  default_workdays: [1, 2, 3, 4, 5],
  login_max_attempts: 5,
  login_lock_minutes: 15,
  kvkk_url: null,
  selection_retention_months: 24,
};

describe("varsayılanlar formu", () => {
  it("veritabanı saatini forma çevirir", () => {
    expect(hhmm("10:30:00")).toBe("10:30");
    expect(hhmm("09:05")).toBe("09:05");
    expect(defaultsDraft(S)).toEqual({
      workdays: [1, 2, 3, 4, 5],
      cutoff: "10:30",
      attempts: "5",
      lockMinutes: "15",
    });
  });

  it("değişiklik yoksa boş yama", () => {
    expect(validateDefaults(S, defaultsDraft(S))).toEqual({ errors: {}, patch: {} });
  });

  it("yalnızca değişen kolonlar yazılır; günler sıralı ve tekil", () => {
    const r = validateDefaults(S, {
      workdays: [6, 1, 2, 3, 4, 5, 6],
      cutoff: "11:00",
      attempts: "5",
      lockMinutes: "30",
    });
    expect(r.errors).toEqual({});
    expect(r.patch).toEqual({
      default_workdays: [1, 2, 3, 4, 5, 6],
      default_cutoff_time: "11:00",
      login_lock_minutes: 30,
    });
  });

  it("aynı günler farklı sırada gelirse değişiklik sayılmaz", () => {
    expect(validateDefaults(S, { ...defaultsDraft(S), workdays: [5, 4, 3, 2, 1] }).patch).toEqual({});
  });

  it("sınırlar veritabanındakiyle aynı", () => {
    const r = validateDefaults(S, { workdays: [], cutoff: "", attempts: "0", lockMinutes: "1441" });
    expect(r.errors).toEqual({
      workdays: "workdays",
      cutoff: "cutoff",
      attempts: "attempts",
      lockMinutes: "lockMinutes",
    });
    expect(r.patch).toEqual({});
    expect(validateDefaults(S, { ...defaultsDraft(S), attempts: "50", lockMinutes: "1440" }).errors).toEqual(
      {},
    );
    expect(validateDefaults(S, { ...defaultsDraft(S), attempts: "51" }).errors).toEqual({
      attempts: "attempts",
    });
    expect(validateDefaults(S, { ...defaultsDraft(S), attempts: "2.5" }).errors).toEqual({
      attempts: "attempts",
    });
    expect(validateDefaults(S, { ...defaultsDraft(S), cutoff: "25:00" }).errors).toEqual({
      cutoff: "cutoff",
    });
  });

  it("gün listesi 1–7 dışını atar", () => {
    expect(sortedDays([7, 0, 3, 3, 8, 1])).toEqual([1, 3, 7]);
  });
});

describe("KVKK ve saklama formu", () => {
  it("boş bağlantı null yazılır, https zorunlu", () => {
    expect(privacyDraft(S)).toEqual({ kvkkUrl: "", retention: "24" });
    expect(validatePrivacy(S, { kvkkUrl: "  https://aroma.test/kvkk ", retention: "24" })).toEqual({
      errors: {},
      patch: { kvkk_url: "https://aroma.test/kvkk" },
    });
    expect(
      validatePrivacy({ ...S, kvkk_url: "https://x.test" }, { kvkkUrl: "", retention: "24" }).patch,
    ).toEqual({
      kvkk_url: null,
    });
    expect(validatePrivacy(S, { kvkkUrl: "http://aroma.test", retention: "24" }).errors).toEqual({
      kvkkUrl: "kvkkUrl",
    });
    expect(validatePrivacy(S, { kvkkUrl: "https://", retention: "24" }).errors).toEqual({
      kvkkUrl: "kvkkUrl",
    });
    expect(validatePrivacy(S, { kvkkUrl: "javascript:alert(1)", retention: "24" }).errors).toEqual({
      kvkkUrl: "kvkkUrl",
    });
  });

  it("saklama süresi 1–120 ay", () => {
    expect(validatePrivacy(S, { kvkkUrl: "", retention: "36" }).patch).toEqual({
      selection_retention_months: 36,
    });
    expect(validatePrivacy(S, { kvkkUrl: "", retention: "0" }).errors).toEqual({ retention: "retention" });
    expect(validatePrivacy(S, { kvkkUrl: "", retention: "121" }).errors).toEqual({ retention: "retention" });
  });
});
