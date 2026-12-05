// Service worker şablonunun davranışı (sw.js): taklit `caches` ve `fetch` ile, tarayıcısız.
import { describe, expect, it, vi } from "vitest";
import { serviceWorkerSource } from "./pwa.ts";

const ORIGIN = "https://menu.ornek.com";
const SUPABASE = "https://abc123.supabase.co";

type Req = { url: string; method: string; mode: string; cache?: string };
type Ev = { request?: Req; waitUntil(p: Promise<unknown>): void; respondWith(p: Promise<Response>): void };

const keyOf = (r: Req | string) => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;

function loadSw({ precache = ["/", "/assets/index-a.js"], version = "v1" } = {}) {
  const handlers: Record<string, (e: Ev) => void> = {};
  const store = new Map<string, Map<string, Response>>();
  const cacheFor = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name)!;
    return {
      async addAll(reqs: Req[]) {
        for (const r of reqs) {
          const res = await network(r);
          if (!res.ok) throw new TypeError("addAll: yanıt başarısız");
          map.set(keyOf(r), res);
        }
      },
      async match(r: Req | string, options: { ignoreVary?: boolean } = {}) {
        const hit = map.get(keyOf(r));
        // Cache API: yanıtta Vary varsa ve istek başlıkları farklıysa eşleşmez (taklitte: hep farklı)
        if (hit?.headers.has("vary") && !options.ignoreVary) return undefined;
        return hit?.clone();
      },
      async put(r: Req | string, res: Response) {
        map.set(keyOf(r), res);
      },
    };
  };
  const caches = {
    open: async (name: string) => cacheFor(name),
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };
  let offline = false;
  const network = vi.fn(async (r: Req) => {
    if (offline) throw new TypeError("Failed to fetch");
    const url = new URL(r.url, ORIGIN);
    if (url.pathname === "/assets/yok.js")
      return new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    if (url.pathname === "/assets/hata.js") return new Response("", { status: 500 });
    const html = url.pathname === "/" || r.mode === "navigate";
    return new Response(html ? "<!doctype html><title>ağ</title>" : `ağ:${url.pathname}`, {
      headers: { "content-type": html ? "text/html" : "text/javascript", vary: "Origin" },
    });
  });
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: (e: Ev) => void) => (handlers[type] = fn),
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
  };
  // Request: taklit fetch Request nesnesi yerine düz nesne alır (mode "navigate" kurucu ile yaratılamaz)
  class FakeRequest {
    url: string;
    method = "GET";
    mode = "cors";
    cache: string | undefined;
    constructor(url: string, init: { cache?: string } = {}) {
      this.url = new URL(url, ORIGIN).href;
      this.cache = init.cache;
    }
  }
  new Function("self", "caches", "fetch", "Request", serviceWorkerSource({ version, precache }))(
    self,
    caches,
    network,
    FakeRequest,
  );

  const run = async (type: string, request?: Req) => {
    let wait: Promise<unknown> | undefined;
    let responded: Promise<Response> | undefined;
    handlers[type]!({ request, waitUntil: (p) => (wait = p), respondWith: (p) => (responded = p) });
    await wait;
    return responded;
  };
  const get = (url: string, mode = "cors"): Req => ({ url: new URL(url, ORIGIN).href, method: "GET", mode });
  return {
    store,
    network,
    self,
    run,
    get,
    setOffline: (v: boolean) => (offline = v),
    fetch: (r: Req) => run("fetch", r),
  };
}

describe("service worker", () => {
  it("kurulumda dosya listesini HTTP önbelleğini atlayarak sürüm önbelleğine yazar ve hemen etkinleşir", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect([...sw.store.keys()]).toEqual(["cma-v1"]);
    expect([...sw.store.get("cma-v1")!.keys()]).toEqual([`${ORIGIN}/`, `${ORIGIN}/assets/index-a.js`]);
    expect(sw.network.mock.calls.every(([r]) => r.cache === "reload")).toBe(true);
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });

  it("etkinleşince eski sürümlerin önbelleğini siler, başkalarına dokunmaz ve sayfaları devralır", async () => {
    const sw = loadSw({ version: "v2" });
    sw.store.set("cma-v1", new Map());
    sw.store.set("baska-onbellek", new Map());
    await sw.run("install");
    await sw.run("activate");
    expect([...sw.store.keys()].sort()).toEqual(["baska-onbellek", "cma-v2"]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });

  it("Supabase (API, RPC, Auth, Storage) ve diğer kökenler hiç ele alınmaz", async () => {
    const sw = loadSw();
    await sw.run("install");
    for (const path of [
      "/rest/v1/rpc/employee_week",
      "/rest/v1/firms?select=*",
      "/auth/v1/token",
      "/storage/v1/object/public/dishes/x/400.webp",
    ]) {
      expect(await sw.fetch(sw.get(`${SUPABASE}${path}`))).toBeUndefined();
    }
    expect(await sw.fetch(sw.get("https://baska.example/assets/index-a.js"))).toBeUndefined();
  });

  it("GET olmayan istek ele alınmaz", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect(await sw.fetch({ ...sw.get("/assets/index-a.js"), method: "POST" })).toBeUndefined();
  });

  it("sayfa gezintisi ağdan; ağ yoksa önbellekteki kabuk", async () => {
    const sw = loadSw();
    await sw.run("install");
    const online = await sw.fetch(sw.get("/aksoy/menu?gun=2026-12-07", "navigate"));
    expect(await online!.text()).toContain("ağ");
    sw.setOffline(true);
    const offline = await sw.fetch(sw.get("/aksoy/menu", "navigate"));
    expect(offline!.headers.get("content-type")).toContain("text/html");
    expect(sw.network).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "navigate" }));
  });

  it("listedeki dosya önbellekten, ağa gitmeden (Vary: Origin eşleşmeyi bozmaz)", async () => {
    const sw = loadSw();
    await sw.run("install");
    sw.network.mockClear();
    const res = await sw.fetch(sw.get("/assets/index-a.js"));
    expect(await res!.text()).toBe("ağ:/assets/index-a.js");
    expect(sw.network).not.toHaveBeenCalled();
  });

  it("listede olmayan derleme dosyası ağdan alınıp önbelleğe yazılır; HTML ya da hata yanıtı yazılmaz", async () => {
    const sw = loadSw();
    await sw.run("install");
    await sw.fetch(sw.get("/assets/sonradan.js"));
    await sw.fetch(sw.get("/assets/yok.js")); // Pages SPA yönlendirmesi: eksik dosyaya index.html döner
    await sw.fetch(sw.get("/assets/hata.js"));
    const cached = [...sw.store.get("cma-v1")!.keys()];
    expect(cached).toContain(`${ORIGIN}/assets/sonradan.js`);
    expect(cached).not.toContain(`${ORIGIN}/assets/yok.js`);
    expect(cached).not.toContain(`${ORIGIN}/assets/hata.js`);
  });

  it("listede olmayan diğer aynı kökenli adresler ele alınmaz", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect(await sw.fetch(sw.get("/tenant/assets/baska.png"))).toBeUndefined();
    expect(await sw.fetch(sw.get("/sw.js"))).toBeUndefined();
  });
});
