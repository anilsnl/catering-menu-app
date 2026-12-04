import type { GrantAdminResult } from "@cma/supabase";
import { describe, expect, it } from "vitest";
import {
  ADMIN_HINTS,
  byRole,
  errorKey,
  filterByFirm,
  inviteErrorKey,
  parseGrantResult,
  removeBlock,
  runAddFlow,
  validateAddForm,
  type AdminUser,
  type InviteResult,
} from "./logic.ts";

const E = "admin.admins.errors.";

describe("sunucu hatası → sözlük anahtarı", () => {
  it("her #70 ipucu kendi metnine eşlenir", () => {
    for (const hint of ADMIN_HINTS) {
      expect(errorKey({ code: "P0001", message: "x", hint })).toBe(`${E}${hint}`);
    }
    expect(ADMIN_HINTS).toEqual(
      expect.arrayContaining(["self", "last_catering_admin", "already_member", "role_conflict"]),
    );
  });

  it("yetki hatası (42501) ve bilinmeyen hata", () => {
    expect(errorKey({ code: "42501", message: "Yalnızca catering yöneticisi" })).toBe(`${E}forbidden`);
    expect(errorKey({ code: "P0001", message: "x", hint: "quota_exceeded" })).toBe(`${E}generic`);
    expect(errorKey(new TypeError("Failed to fetch"))).toBe(`${E}generic`);
    expect(errorKey(null)).toBe(`${E}generic`);
  });

  it("davet fonksiyonunun hata kodları", () => {
    expect(inviteErrorKey("invalid_email", 400)).toBe(`${E}invalid_email`);
    expect(inviteErrorKey("invalid_full_name", 400)).toBe(`${E}invalid_full_name`);
    expect(inviteErrorKey("invalid_role", 400)).toBe(`${E}invalid`);
    expect(inviteErrorKey("firm_not_found", 404)).toBe(`${E}firm_not_found`);
    expect(inviteErrorKey("invite_failed", 502)).toBe(`${E}invite_failed`);
    expect(inviteErrorKey("forbidden", 403)).toBe(`${E}forbidden`);
    expect(inviteErrorKey(null, 401)).toBe(`${E}forbidden`);
    expect(inviteErrorKey("profile_failed", 500)).toBe(`${E}generic`);
    expect(inviteErrorKey(null, 500)).toBe(`${E}generic`);
  });
});

describe("grant_admin dönüşü", () => {
  it("bilinen biçimler", () => {
    expect(parseGrantResult({ status: "linked", user_id: "u1" })).toEqual({
      status: "linked",
      user_id: "u1",
    });
    expect(parseGrantResult({ status: "restored", user_id: "u1" })).toEqual({
      status: "restored",
      user_id: "u1",
    });
    expect(parseGrantResult({ status: "invite_required" })).toEqual({ status: "invite_required" });
  });

  it("beklenmeyen biçim hata", () => {
    expect(() => parseGrantResult(null)).toThrow();
    expect(() => parseGrantResult({ status: "linked" })).toThrow();
    expect(() => parseGrantResult({ status: "ok" })).toThrow();
  });
});

/** Sahte bağımlılıklar: her çağrıda sıradaki yanıt döner; çağrılar sayılır. */
function fakes(grants: (GrantAdminResult | Error)[], invites: (InviteResult | Error)[] = []) {
  const calls = { grant: 0, invite: 0 };
  return {
    calls,
    deps: {
      grant: async () => {
        const r = grants[calls.grant++];
        if (!r) throw new Error("beklenmeyen grant çağrısı");
        if (r instanceof Error) throw r;
        return r;
      },
      invite: async () => {
        const r = invites[calls.invite++];
        if (!r) throw new Error("beklenmeyen davet çağrısı");
        if (r instanceof Error) throw r;
        return r;
      },
    },
  };
}
const dbError = (hint: string) => Object.assign(new Error("x"), { code: "P0001", hint });

describe("ekleme akışı (karar fonksiyonu)", () => {
  it("hesabı olan firma yetkilisi firmaya bağlanır; davet gönderilmez", async () => {
    const f = fakes([{ status: "linked", user_id: "u1" }]);
    expect(await runAddFlow(f.deps)).toEqual({ ok: true, status: "linked" });
    expect(f.calls).toEqual({ grant: 1, invite: 0 });
  });

  it("yetkisi kaldırılmış hesap yeniden açılır; davet gönderilmez", async () => {
    const f = fakes([{ status: "restored", user_id: "u1" }]);
    expect(await runAddFlow(f.deps)).toEqual({ ok: true, status: "restored" });
    expect(f.calls).toEqual({ grant: 1, invite: 0 });
  });

  it("hesap yoksa davet gönderilir", async () => {
    const f = fakes([{ status: "invite_required" }], [{ ok: true }]);
    expect(await runAddFlow(f.deps)).toEqual({ ok: true, status: "invited" });
    expect(f.calls).toEqual({ grant: 1, invite: 1 });
  });

  it("davet 409 user_exists dönerse grant_admin bir kez daha denenir", async () => {
    const f = fakes(
      [{ status: "invite_required" }, { status: "linked", user_id: "u1" }],
      [{ ok: false, status: 409, code: "user_exists" }],
    );
    expect(await runAddFlow(f.deps)).toEqual({ ok: true, status: "linked" });
    expect(f.calls).toEqual({ grant: 2, invite: 1 });
  });

  it("ikinci deneme de davet isterse döngüye girmez, hata verir", async () => {
    const f = fakes(
      [{ status: "invite_required" }, { status: "invite_required" }],
      [{ ok: false, status: 409, code: "user_exists" }],
    );
    expect(await runAddFlow(f.deps)).toEqual({ ok: false, key: `${E}generic` });
    expect(f.calls).toEqual({ grant: 2, invite: 1 });
  });

  it("ikinci denemenin sunucu hatası sözlükten", async () => {
    const f = fakes(
      [{ status: "invite_required" }, dbError("is_catering_admin")],
      [{ ok: false, status: 409, code: "user_exists" }],
    );
    expect(await runAddFlow(f.deps)).toEqual({ ok: false, key: `${E}is_catering_admin` });
  });

  it("grant_admin hatası davete geçmez", async () => {
    const f = fakes([dbError("role_conflict")]);
    expect(await runAddFlow(f.deps)).toEqual({ ok: false, key: `${E}role_conflict` });
    expect(f.calls).toEqual({ grant: 1, invite: 0 });
  });

  it("davet hatası ve ağ hatası", async () => {
    const f = fakes([{ status: "invite_required" }], [{ ok: false, status: 502, code: "invite_failed" }]);
    expect(await runAddFlow(f.deps)).toEqual({ ok: false, key: `${E}invite_failed` });
    const g = fakes([{ status: "invite_required" }], [new TypeError("Failed to fetch")]);
    expect(await runAddFlow(g.deps)).toEqual({ ok: false, key: `${E}generic` });
  });
});

describe("ekleme formu doğrulaması", () => {
  const ok = { email: " Yeni@Firma.com ", fullName: "Yeni Kişi", firmId: "f1" };

  it("geçerli form; e-posta küçük harfe ve boşluksuza çevrilir", () => {
    expect(validateAddForm(ok, "firm_admin")).toEqual({
      ok: true,
      value: { email: "yeni@firma.com", fullName: "Yeni Kişi", firmId: "f1" },
    });
    expect(validateAddForm({ ...ok, firmId: "" }, "catering_admin")).toEqual({
      ok: true,
      value: { email: "yeni@firma.com", fullName: "Yeni Kişi", firmId: null },
    });
  });

  it("hatalı alanlar", () => {
    expect(validateAddForm({ email: "yeni@", fullName: "Y", firmId: "" }, "firm_admin")).toEqual({
      ok: false,
      errors: { email: true, fullName: true, firm: true },
    });
    expect(validateAddForm({ ...ok, fullName: "x".repeat(121) }, "firm_admin")).toEqual({
      ok: false,
      errors: { email: false, fullName: true, firm: false },
    });
  });
});

const user = (over: Partial<AdminUser>): AdminUser => ({
  user_id: "u",
  email: "u@test.local",
  full_name: "U",
  role: "firm_admin",
  firm_ids: [],
  created_at: "2026-12-01T00:00:00Z",
  last_sign_in_at: null,
  pending: true,
  ...over,
});

describe("liste", () => {
  const users = [
    user({ user_id: "a1", role: "catering_admin" }),
    user({ user_id: "b1", firm_ids: ["f1", "f2"] }),
    user({ user_id: "b2", firm_ids: ["f2"] }),
  ];

  it("role göre ayrılır", () => {
    expect(byRole(users, "catering_admin").map((u) => u.user_id)).toEqual(["a1"]);
    expect(byRole(users, "firm_admin").map((u) => u.user_id)).toEqual(["b1", "b2"]);
  });

  it("firma filtresi; filtre yoksa hepsi", () => {
    expect(filterByFirm(users, "f1").map((u) => u.user_id)).toEqual(["b1"]);
    expect(filterByFirm(users, "f2").map((u) => u.user_id)).toEqual(["b1", "b2"]);
    expect(filterByFirm(users, null)).toBe(users);
  });
});

describe("yetkiyi kaldırma", () => {
  it("kişi kendi yetkisini kaldıramaz", () => {
    expect(removeBlock(user({ user_id: "a1", role: "catering_admin" }), "a1", 3)).toBe("self");
  });

  it("son catering yöneticisi kaldırılamaz", () => {
    expect(removeBlock(user({ user_id: "a2", role: "catering_admin" }), "a1", 1)).toBe("last");
    expect(removeBlock(user({ user_id: "a2", role: "catering_admin" }), "a1", 2)).toBeNull();
  });

  it("firma yetkilisi her zaman kaldırılabilir", () => {
    expect(removeBlock(user({ user_id: "b1" }), "a1", 1)).toBeNull();
  });
});
