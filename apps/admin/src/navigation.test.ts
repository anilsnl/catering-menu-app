import { describe, expect, it } from "vitest";
import { ROUTES, canAccess, homeFor, navFor, routeFor } from "./navigation.ts";

describe("rota tablosu", () => {
  it("catering admin dokuz bölümü, firma yetkilisi üç bölümü görür", () => {
    expect(navFor("catering_admin").map((r) => r.key)).toEqual([
      "weeklyMenu",
      "dishes",
      "packages",
      "firms",
      "employees",
      "selections",
      "landing",
      "settings",
      "admins",
    ]);
    expect(navFor("firm_admin").map((r) => r.key)).toEqual(["myEmployees", "reconciliation", "qrPoster"]);
  });

  it("rol ana sayfası menünün ilk öğesi", () => {
    expect(homeFor("catering_admin")).toBe("/haftalik-menu");
    expect(homeFor("firm_admin")).toBe("/calisanlarim");
  });

  it("firma yetkilisi catering sayfalarına erişemez, catering admin firma sayfalarına erişemez", () => {
    expect(canAccess("firm_admin", "/yemekler")).toBe(false);
    expect(canAccess("firm_admin", "/calisanlarim")).toBe(true);
    expect(canAccess("catering_admin", "/yemekler")).toBe(true);
    expect(canAccess("catering_admin", "/calisanlarim")).toBe(false);
    expect(canAccess("catering_admin", "/yoneticiler")).toBe(true);
    expect(canAccess("firm_admin", "/yoneticiler")).toBe(false);
    expect(canAccess("firm_admin", "/qr-afisi")).toBe(true);
    expect(canAccess("catering_admin", "/qr-afisi")).toBe(false);
  });

  it("catering admin mutabakatı menüde görmeden açabilir (firma ekranından bağlantıyla, #26)", () => {
    expect(navFor("catering_admin").some((r) => r.key === "reconciliation")).toBe(false);
    expect(canAccess("catering_admin", "/mutabakat")).toBe(true);
    expect(canAccess("firm_admin", "/mutabakat")).toBe(true);
    expect(canAccess("catering_admin", "/calisanlarim")).toBe(false);
  });

  it("yollar ve sözlük anahtarları benzersiz, her rotanın en az bir rolü var", () => {
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((r) => r.key)).size).toBe(ROUTES.length);
    for (const r of ROUTES) expect(r.roles.length).toBeGreaterThan(0);
  });

  it("alt yollar ana bölüme bağlanır, bilinmeyen yol bulunmaz", () => {
    expect(routeFor("/yemekler/123")?.key).toBe("dishes");
    expect(routeFor("/yok")).toBeUndefined();
  });
});
