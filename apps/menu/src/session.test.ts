import { guardStorage } from "@cma/config/storage";
import { describe, expect, it } from "vitest";
import { createSessionStore, formatCountdown, takeQrFromUrl } from "./session.ts";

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

describe("session store", () => {
  const now = () => new Date("2026-12-04T10:00:00Z");

  it('writes to the persistent store with "remember me" on and to the tab store with it off', () => {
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

  it("ignores and deletes an expired or corrupt session", () => {
    const local = new MemoryStorage();
    const store = createSessionStore({ local, tab: new MemoryStorage(), now });
    store.save("aksoy", session("2026-12-04T09:59:59Z"), true);
    expect(store.load("aksoy")).toBeNull();
    expect(local.m.size).toBe(0);
    local.setItem("cma.session.aksoy", "{bozuk");
    expect(store.load("aksoy")).toBeNull();
  });

  it("keeps firms apart; clear removes only that firm's session", () => {
    const store = createSessionStore({ local: new MemoryStorage(), tab: new MemoryStorage(), now });
    store.save("aksoy", session("2026-12-05T00:00:00Z"), true);
    expect(store.load("deniz")).toBeNull();
    store.clear("deniz");
    expect(store.load("aksoy")).not.toBeNull();
    store.clear("aksoy");
    expect(store.load("aksoy")).toBeNull();
  });

  it("stores the QR token per firm", () => {
    const store = createSessionStore({ local: new MemoryStorage(), tab: new MemoryStorage(), now });
    expect(store.qr("aksoy")).toBeNull();
    store.saveQr("aksoy", "abc");
    expect(store.qr("aksoy")).toBe("abc");
  });

  it("keeps the sign-in and the QR token for the page when the browser blocks storage (#166)", () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    const store = createSessionStore({ local: guardStorage(blocked), tab: guardStorage(blocked), now });
    expect(store.load("aksoy")).toBeNull();
    store.saveQr("aksoy", "abc");
    store.save("aksoy", session("2026-12-05T00:00:00Z"), false);
    expect(store.qr("aksoy")).toBe("abc");
    expect(store.load("aksoy")?.token).toBe("t");
    store.clear("aksoy");
    expect(store.load("aksoy")).toBeNull();
  });
});

describe("helpers", () => {
  it("takes the QR parameter and removes it from the address", () => {
    expect(takeQrFromUrl("?q=abc123&x=1")).toEqual({ qr: "abc123", rest: "?x=1" });
    expect(takeQrFromUrl("?x=1")).toEqual({ qr: null, rest: "?x=1" });
    expect(takeQrFromUrl("?q=")).toEqual({ qr: null, rest: "" });
  });

  it("formats the countdown as m:ss", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(900)).toBe("15:00");
  });
});
