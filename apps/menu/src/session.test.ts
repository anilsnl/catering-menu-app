import { describe, expect, it } from "vitest";
import { createSessionStore, formatCountdown, pickQr, takeQrFromUrl } from "./session.ts";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
}

const session = (expiresAt: string) => ({
  token: "t",
  expiresAt,
  firstName: "Ayşe",
  firm: { name: "Aksoy", slug: "aksoy", logo_path: null },
});

describe("oturum deposu", () => {
  const now = () => new Date("2026-12-04T10:00:00Z");

  it("hatırla açıkken kalıcı depoya, kapalıyken sekme deposuna yazar", () => {
    const local = new MemoryStorage();
    const tab = new MemoryStorage();
    const store = createSessionStore({ local, tab, now });
    store.save("aksoy", session("2026-12-05T00:00:00Z"), true);
    expect(local.m.size).toBe(1);
    expect(tab.m.size).toBe(0);
    store.save("aksoy", session("2026-12-05T00:00:00Z"), false);
    expect(local.m.size).toBe(0);
    expect(tab.m.size).toBe(1);
    expect(store.load("aksoy")?.firstName).toBe("Ayşe");
  });

  it("süresi geçmiş ya da bozuk oturum okunmaz ve silinir", () => {
    const local = new MemoryStorage();
    const store = createSessionStore({ local, tab: new MemoryStorage(), now });
    store.save("aksoy", session("2026-12-04T09:59:59Z"), true);
    expect(store.load("aksoy")).toBeNull();
    expect(local.m.size).toBe(0);
    local.setItem("cma.session.aksoy", "{bozuk");
    expect(store.load("aksoy")).toBeNull();
  });

  it("firmalar birbirinin oturumunu görmez; clear yalnızca o firmayı siler", () => {
    const store = createSessionStore({ local: new MemoryStorage(), tab: new MemoryStorage(), now });
    store.save("aksoy", session("2026-12-05T00:00:00Z"), true);
    expect(store.load("deniz")).toBeNull();
    store.clear("deniz");
    expect(store.load("aksoy")).not.toBeNull();
    store.clear("aksoy");
    expect(store.load("aksoy")).toBeNull();
  });

  it("QR token firma için saklanır", () => {
    const store = createSessionStore({ local: new MemoryStorage(), tab: new MemoryStorage(), now });
    expect(store.qr("aksoy")).toBeNull();
    store.saveQr("aksoy", "abc");
    expect(store.qr("aksoy")).toBe("abc");
  });
});

describe("yardımcılar", () => {
  it("QR parametresini alır ve adresten siler", () => {
    expect(takeQrFromUrl("?q=abc123&x=1")).toEqual({ qr: "abc123", rest: "?x=1", launch: false });
    expect(takeQrFromUrl("?x=1")).toEqual({ qr: null, rest: "?x=1", launch: false });
    expect(takeQrFromUrl("?q=")).toEqual({ qr: null, rest: "", launch: false });
  });

  it("ana ekrandan açılış işaretini (start_url) de adresten siler", () => {
    expect(takeQrFromUrl("?q=abc&uygulama=1")).toEqual({ qr: "abc", rest: "", launch: true });
  });

  it("token önceliği: QR/kodla gelen adres saklananı ezer; ana ekrandan açılışta saklanan (daha yeni) geçerli", () => {
    // QR okutuldu ya da firma kodu girildi: adresteki token yenidir
    expect(pickQr({ fromUrl: "yeni", stored: "eski", launch: false })).toBe("yeni");
    // Kurulu uygulama açıldı: start_url kurulumdaki token'ı taşır; cihazda daha yenisi olabilir (QR yenilendi)
    expect(pickQr({ fromUrl: "kurulum", stored: "yeni", launch: true })).toBe("yeni");
    // iOS: ana ekran uygulamasının depolaması boş, ilk açılışta start_url'deki token kullanılır
    expect(pickQr({ fromUrl: "kurulum", stored: null, launch: true })).toBe("kurulum");
    expect(pickQr({ fromUrl: null, stored: "saklı", launch: false })).toBe("saklı");
    expect(pickQr({ fromUrl: null, stored: null, launch: false })).toBeNull();
  });

  it("geri sayım dakika:saniye", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(900)).toBe("15:00");
  });
});
