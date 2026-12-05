import { afterEach, describe, expect, it, vi } from "vitest";
import { guardStorage } from "./storage.ts";

/** A Web Storage stand-in; `failWrites` makes `setItem` throw like a full quota. */
class FakeStorage {
  data = new Map<string, string>();
  failWrites = false;
  getItem = (key: string) => this.data.get(key) ?? null;
  setItem = (key: string, value: string) => {
    if (this.failWrites) throw new DOMException("Quota exceeded", "QuotaExceededError");
    this.data.set(key, value);
  };
  removeItem = (key: string) => void this.data.delete(key);
  get length() {
    return this.data.size;
  }
  clear = () => this.data.clear();
  key = (i: number) => [...this.data.keys()][i] ?? null;
}

const blocked = () => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

describe("guardStorage", () => {
  it("uses the real storage when it works, and leaves no probe key behind", () => {
    const real = new FakeStorage();
    const store = guardStorage(() => real);
    expect(store.persistent).toBe(true);
    store.setItem("k", "v");
    expect(real.data).toEqual(new Map([["k", "v"]]));
    expect(store.getItem("k")).toBe("v");
    store.removeItem("k");
    expect(real.data.size).toBe(0);
    expect(store.getItem("k")).toBeNull();
  });

  it("falls back to memory when reading the storage throws (Safari or Chrome blocking all cookies)", () => {
    const store = guardStorage(blocked);
    expect(store.persistent).toBe(false);
    expect(store.getItem("k")).toBeNull();
    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
    store.removeItem("k");
    expect(store.getItem("k")).toBeNull();
  });

  it("falls back to memory when the storage exists but refuses writes (zero quota)", () => {
    const real = new FakeStorage();
    real.failWrites = true;
    const store = guardStorage(() => real);
    expect(store.persistent).toBe(false);
    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
    expect(real.data.size).toBe(0);
  });

  it("falls back to memory when there is no storage at all (non-browser runtime)", () => {
    const store = guardStorage(() => undefined as unknown as Storage);
    expect(store.persistent).toBe(false);
    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
  });

  it("keeps a value in memory for the page when a later write fails, and prefers it over the stale stored one", () => {
    const real = new FakeStorage();
    const store = guardStorage(() => real);
    store.setItem("k", "old");
    real.failWrites = true;
    expect(() => store.setItem("k", "new")).not.toThrow();
    expect(store.getItem("k")).toBe("new");
    real.failWrites = false;
    store.setItem("k", "newer");
    expect(real.data.get("k")).toBe("newer");
    expect(store.getItem("k")).toBe("newer");
    store.removeItem("k");
    expect(store.getItem("k")).toBeNull();
  });

  it("never throws when the storage starts throwing after it was opened", () => {
    const real = new FakeStorage();
    const store = guardStorage(() => real);
    real.getItem = blocked;
    real.removeItem = blocked;
    real.setItem = blocked;
    expect(store.getItem("k")).toBeNull();
    expect(() => store.removeItem("k")).not.toThrow();
    expect(() => store.setItem("k", "v")).not.toThrow();
    expect(store.getItem("k")).toBe("v");
  });
});

describe("safeStorage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("opens each kind once, so every caller in the page shares the same values", async () => {
    vi.stubGlobal("localStorage", new FakeStorage());
    vi.stubGlobal("sessionStorage", new FakeStorage());
    const { safeStorage } = await import("./storage.ts");
    expect(safeStorage("local")).toBe(safeStorage("local"));
    expect(safeStorage("session")).not.toBe(safeStorage("local"));
    safeStorage("session").setItem("k", "v");
    expect((globalThis.sessionStorage as unknown as FakeStorage).data.get("k")).toBe("v");
    expect(safeStorage("local").getItem("k")).toBeNull();
  });

  it("does not throw when the browser blocks both storages", async () => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(globalThis, name, { get: blocked, configurable: true });
    try {
      const { safeStorage } = await import("./storage.ts");
      const local = safeStorage("local");
      expect(local.persistent).toBe(false);
      local.setItem("cma.locale", "en");
      expect(safeStorage("local").getItem("cma.locale")).toBe("en");
      expect(safeStorage("session").persistent).toBe(false);
    } finally {
      for (const name of ["localStorage", "sessionStorage"]) Reflect.deleteProperty(globalThis, name);
    }
  });
});
