import { describe, expect, it } from "vitest";
import { FIRM_PARAM, resolveFirm, withFirm } from "./firmSelection.ts";

const AKSOY = { id: "f1", name: "Aksoy Lojistik" };
const NOVA = { id: "f2", name: "Nova Yazılım" };

describe("firma seçimi çözümü", () => {
  it("adresteki id yetkili olunan firmalardan biriyse o firma", () => {
    expect(resolveFirm([AKSOY, NOVA], "f2")).toBe(NOVA);
  });

  it("id yoksa, geçersizse ya da yetkisizse ilk firmaya düşer", () => {
    expect(resolveFirm([AKSOY, NOVA], null)).toBe(AKSOY);
    expect(resolveFirm([AKSOY, NOVA], "")).toBe(AKSOY);
    expect(resolveFirm([AKSOY, NOVA], "baskasinin-firmasi")).toBe(AKSOY);
  });

  it("hiç firma yoksa seçim yok", () => {
    expect(resolveFirm([], "f1")).toBeNull();
    expect(resolveFirm([], null)).toBeNull();
  });
});

describe("bölüm bağlantısına seçili firma", () => {
  it("adres parametresi olarak eklenir", () => {
    expect(FIRM_PARAM).toBe("firma");
    expect(withFirm("/mutabakat", "f2")).toBe("/mutabakat?firma=f2");
  });

  it("firma yoksa yol aynen kalır", () => {
    expect(withFirm("/calisanlarim", null)).toBe("/calisanlarim");
    expect(withFirm("/calisanlarim", undefined)).toBe("/calisanlarim");
  });

  it("id adreste kaçışlanır", () => {
    expect(withFirm("/mutabakat", "a b&c")).toBe("/mutabakat?firma=a+b%26c");
  });
});
