// Service worker kaydı ve güncelleme akışı (sw-client): taklit navigator.serviceWorker, document ve caches.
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
  doc.querySelector = () => ({ src: "https://menu.ornek.com/assets/index-ESKI.js" });
  const caches = { match: vi.fn(async (url: string) => (cached.includes(url) ? {} : undefined)) };
  // takeOver'daki denetleyici `state` taşımaz: hemen etkin sayılır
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
    /** Yeni service worker sayfayı devraldı. */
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
  it("/sw.js'i kök kapsamla ve HTTP önbelleğini atlayarak kaydeder", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    expect(s.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
  });

  it("ilk kurulumda (önceden denetleyen yoktu) yenileme önermez", async () => {
    const s = setup({ controlled: false });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).not.toHaveBeenCalled();
    expect(s.reload).not.toHaveBeenCalled();
  });

  it("yeni sürüm devraldığında sayfanın giriş betiği yeni önbellekteyse sayfa güncel: bir şey yapmaz", async () => {
    const s = setup({ cached: ["https://menu.ornek.com/assets/index-ESKI.js"] });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("sayfa eskiyse yenilemeyi önerir; önerinin düğmesi sayfayı yeniler", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await s.takeOver();
    expect(s.onStale).toHaveBeenCalledTimes(1);
    expect(s.reload).not.toHaveBeenCalled();
    s.onStale.mock.calls[0]![0]();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it("eski önbellekler silinmeden (activate bitmeden) karar vermez: devralma anında eski kopya hâlâ duruyor", async () => {
    const cached = ["https://menu.ornek.com/assets/index-ESKI.js"];
    const s = setup({ cached });
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    const worker = Object.assign(new EventTarget(), { state: "activating" });
    s.container.controller = worker;
    s.container.dispatchEvent(new Event("controllerchange"));
    await tick();
    expect(s.onStale).not.toHaveBeenCalled();
    cached.length = 0; // activate: eski sürümün önbelleği silindi
    worker.state = "activated";
    worker.dispatchEvent(new Event("statechange"));
    await tick();
    await tick();
    expect(s.onStale).toHaveBeenCalledTimes(1);
  });

  it("reloadWhenHidden: eski sayfa arka plana geçince kendiliğinden yenilenir", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, reloadWhenHidden: true, env: s.env });
    await tick();
    await s.takeOver();
    expect(s.reload).not.toHaveBeenCalled();
    await s.setVisibility("hidden");
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it("reloadWhenHidden: sayfa zaten arka plandayken eskirse hemen yenilenir", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, reloadWhenHidden: true, env: s.env });
    await tick();
    s.doc.visibilityState = "hidden";
    await s.takeOver();
    expect(s.reload).toHaveBeenCalledTimes(1);
    expect(s.onStale).not.toHaveBeenCalled();
  });

  it("reloadWhenHidden kapalıysa (admin: kaydedilmemiş form olabilir) arka planda yenilemez", async () => {
    const s = setup();
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    await s.takeOver();
    await s.setVisibility("hidden");
    expect(s.reload).not.toHaveBeenCalled();
  });

  it("uygulama öne gelince en çok aralık başına bir kez güncelleme denetler", async () => {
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

  it("service worker yoksa ya da kayıt reddedilirse sessizce çalışmaya devam eder", async () => {
    expect(() => registerServiceWorker({ onStale: vi.fn(), env: { container: undefined } })).not.toThrow();
    const s = setup();
    s.container.register = vi.fn(async () => Promise.reject(new Error("engellendi")));
    registerServiceWorker({ onStale: s.onStale, env: s.env });
    await tick();
    expect(s.onStale).not.toHaveBeenCalled();
  });
});

describe("reloadOnStaleChunk", () => {
  it("yeni sürümden sonra eski parça yüklenemezse bir kez yeniler; döngüye girmez", () => {
    const win = new EventTarget();
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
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
    expect(fire()).toBe(false); // hemen ardından yine: hata olduğu gibi kalır
    expect(reload).toHaveBeenCalledTimes(1);
    now += 60_000;
    fire();
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
