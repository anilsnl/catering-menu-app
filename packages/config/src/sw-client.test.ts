// Service worker registration and update flow (sw-client) with fake navigator.serviceWorker, document and caches.
import { describe, expect, it, vi } from "vitest";
import { registerServiceWorker, reloadOnStaleChunk } from "./sw-client.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup({ controlled = true, cached = [] as string[] } = {}) {
  type Reg = { update: () => Promise<void> };
  const container = new EventTarget() as EventTarget & {
    controller: object | null;
    register: (url: string, options: RegistrationOptions) => Promise<Reg>;
  };
  container.controller = controlled ? {} : null;
  const registration = { update: vi.fn(async () => undefined) };
  const register = vi.fn<(url: string, options: RegistrationOptions) => Promise<Reg>>(
    async () => registration as Reg,
  );
  container.register = register;
  const doc = new EventTarget() as EventTarget & {
    visibilityState: DocumentVisibilityState;
    querySelector: () => unknown;
  };
  doc.visibilityState = "visible";
  doc.querySelector = () => ({ src: "https://menu.example.com/assets/index-OLD.js" });
  const caches = { match: vi.fn(async (url: string) => (cached.includes(url) ? {} : undefined)) };
  // The controller set in takeOver has no `state`: it counts as activated at once
  const reload = vi.fn();
  let now = 0;
  const onStale = vi.fn();
  const env = { container, doc, caches, reload, now: () => now };
  return {
    container,
    register,
    registration,
    doc,
    caches,
    reload,
    onStale,
    env,
    advance: (ms: number) => (now += ms),
    /** A new service worker took over the page. */
    takeOver: async () => {
      container.controller = {};
      container.dispatchEvent(new Event("controllerchange"));
      await tick();
      await tick();
    },
    setVisibility: async (v: DocumentVisibilityState) => {
      doc.visibilityState = v;
      doc.dispatchEvent(new Event("visibilitychange"));
      await tick();
    },
  };
}

describe("registerServiceWorker", () => {
  it("registers /sw.js with the root scope, bypassing the HTTP cache", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    expect(s.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
  });

  it("offers no reload on first install (no previous controller)", async () => {
    const s = setup({ controlled: false });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).not.toHaveBeenCalled();
    expect(s.reload).not.toHaveBeenCalled();
  });

  it("does nothing when the new version caches the page's entry script (the page is current)", async () => {
    const s = setup({ cached: ["https://menu.example.com/assets/index-OLD.js"] });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("offers a reload for a stale page; the offer's action reloads", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).toHaveBeenCalledTimes(1);
    expect(s.reload).not.toHaveBeenCalled();
    s.onStale.mock.calls[0]![0]();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it("reports every new version that takes over, once it is activated, stale page or not (#167)", async () => {
    const s = setup({ cached: ["https://menu.example.com/assets/index-OLD.js"] });
    const onUpdated = vi.fn();
    registerServiceWorker({ onStale: s.onStale, onUpdated, env: s.env });
    const worker = Object.assign(new EventTarget(), { state: "activating" });
    s.container.controller = worker;
    s.container.dispatchEvent(new Event("controllerchange"));
    await tick();
    expect(onUpdated).not.toHaveBeenCalled();
    worker.state = "activated";
    worker.dispatchEvent(new Event("statechange"));
    await tick();
    expect(onUpdated).toHaveBeenCalledTimes(1);
    await s.takeOver();
    expect(onUpdated).toHaveBeenCalledTimes(2);
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("does not report the first install as an update (#167)", async () => {
    const s = setup({ controlled: false });
    const onUpdated = vi.fn();
    registerServiceWorker({ onStale: s.onStale, onUpdated, env: s.env });
    await s.takeOver();
    expect(onUpdated).not.toHaveBeenCalled();
  });

  it("waits for activate to delete old caches before deciding: the old copy still exists at takeover", async () => {
    const cached = ["https://menu.example.com/assets/index-OLD.js"];
    const s = setup({ cached });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    const worker = Object.assign(new EventTarget(), { state: "activating" });
    s.container.controller = worker;
    s.container.dispatchEvent(new Event("controllerchange"));
    await tick();
    expect(s.onStale).not.toHaveBeenCalled();
    cached.length = 0; // activate: the old version's cache is deleted
    worker.state = "activated";
    worker.dispatchEvent(new Event("statechange"));
    await tick();
    await tick();
    expect(s.onStale).toHaveBeenCalledTimes(1);
  });

  it("reloadWhenHidden: a stale page reloads by itself when it goes to the background", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, reloadWhenHidden: true, env: s.env });
    await tick();
    await s.takeOver();
    expect(s.reload).not.toHaveBeenCalled();
    await s.setVisibility("hidden");
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it("reloadWhenHidden: a page that goes stale while hidden reloads at once", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, reloadWhenHidden: true, env: s.env });
    await tick();
    s.doc.visibilityState = "hidden";
    await s.takeOver();
    expect(s.reload).toHaveBeenCalledTimes(1);
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("without reloadWhenHidden (admin: a form may be unsaved) never reloads in the background", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    await s.takeOver();
    await s.setVisibility("hidden");
    expect(s.reload).not.toHaveBeenCalled();
  });

  it("checks for updates at most once per interval when the app comes to the foreground", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, checkEveryMs: 1000, env: s.env });
    await tick();
    await s.setVisibility("hidden");
    await s.setVisibility("visible");
    expect(s.registration.update).not.toHaveBeenCalled();
    s.advance(1001);
    await s.setVisibility("hidden");
    await s.setVisibility("visible");
    expect(s.registration.update).toHaveBeenCalledTimes(1);
    await s.setVisibility("visible");
    expect(s.registration.update).toHaveBeenCalledTimes(1);
  });

  it("keeps working silently without service worker support or when registration is rejected", async () => {
    expect(() => registerServiceWorker({ onStale: vi.fn(), env: { container: undefined } })).not.toThrow();
    const s = setup();
    s.container.register = vi.fn(async () => Promise.reject(new Error("blocked")));
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("does not throw when the browser blocks site data and the serviceWorker and caches getters throw (#166)", () => {
    const insecure = (): never => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.stubGlobal("navigator", Object.defineProperty({}, "serviceWorker", { get: insecure }));
    Object.defineProperty(globalThis, "caches", { get: insecure, configurable: true });
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: vi.fn() });
    try {
      expect(() => registerServiceWorker({ onStale: vi.fn() })).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(globalThis, "caches");
    }
  });
});

describe("reloadOnStaleChunk", () => {
  it("reloads once when an old chunk fails to load after a release; never loops", () => {
    const win = new EventTarget();
    const store = new Map<string, string>();
    const storage = {
      persistent: true,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const reload = vi.fn();
    let now = 100_000;
    reloadOnStaleChunk({ win, storage, reload, now: () => now });
    const fire = () => {
      const e = new Event("vite:preloadError", { cancelable: true });
      win.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(fire()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    now += 1000;
    expect(fire()).toBe(false); // again right after: the error is left as is
    expect(reload).toHaveBeenCalledTimes(1);
    now += 60_000;
    fire();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("with storage that cannot persist, offers the reload instead of reloading by itself (no loop, #166)", () => {
    const memory = new Map<string, string>();
    const storage = {
      persistent: false,
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
    };
    const reload = vi.fn();
    const offerReload = vi.fn();
    // Two page loads: memory does not survive a reload, so a timestamp guard could never stop a loop
    for (let load = 0; load < 2; load++) {
      memory.clear();
      const win = new EventTarget();
      reloadOnStaleChunk({ win, storage, reload, offerReload, now: () => 100_000 });
      const event = new Event("vite:preloadError", { cancelable: true });
      win.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(reload).not.toHaveBeenCalled();
    expect(offerReload).toHaveBeenCalledTimes(2);
    offerReload.mock.calls[0]![0]();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not throw when the browser blocks sessionStorage (default store, #166)", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      configurable: true,
    });
    try {
      const win = new EventTarget();
      const reload = vi.fn();
      const offerReload = vi.fn();
      expect(() => reloadOnStaleChunk({ win, reload, offerReload, now: () => 100_000 })).not.toThrow();
      win.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
      expect(reload).not.toHaveBeenCalled();
      expect(offerReload).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(globalThis, "sessionStorage");
    }
  });
});
