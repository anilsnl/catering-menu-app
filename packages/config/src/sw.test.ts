// Behaviour of the service worker template (sw.js) with fake `caches` and `fetch`, no browser.
import { describe, expect, it, vi } from "vitest";
import { serviceWorkerSource } from "./pwa.ts";

const ORIGIN = "https://menu.example.com";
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
          if (!res.ok) throw new TypeError("addAll: response not ok");
          map.set(keyOf(r), res);
        }
      },
      async match(r: Req | string, options: { ignoreVary?: boolean } = {}) {
        const hit = map.get(keyOf(r));
        // Cache API: with Vary on the response and different request headers there is no match (fake: always different)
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
    if (url.pathname === "/assets/missing.js")
      return new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    if (url.pathname === "/assets/error.js") return new Response("", { status: 500 });
    const html = url.pathname === "/" || r.mode === "navigate";
    return new Response(html ? "<!doctype html><title>network</title>" : `network:${url.pathname}`, {
      headers: { "content-type": html ? "text/html" : "text/javascript", vary: "Origin" },
    });
  });
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: (e: Ev) => void) => (handlers[type] = fn),
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
  };
  // Request: the fake fetch takes plain objects instead of Request (mode "navigate" cannot be constructed)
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
  it("on install, writes the file list to the versioned cache bypassing the HTTP cache, and activates at once", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect([...sw.store.keys()]).toEqual(["cma-v1"]);
    expect([...sw.store.get("cma-v1")!.keys()]).toEqual([`${ORIGIN}/`, `${ORIGIN}/assets/index-a.js`]);
    expect(sw.network.mock.calls.every(([r]) => r.cache === "reload")).toBe(true);
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });

  it("on activate, deletes caches of older versions, leaves other caches alone and claims open pages", async () => {
    const sw = loadSw({ version: "v2" });
    sw.store.set("cma-v1", new Map());
    sw.store.set("other-cache", new Map());
    await sw.run("install");
    await sw.run("activate");
    expect([...sw.store.keys()].sort()).toEqual(["cma-v2", "other-cache"]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });

  it("never handles Supabase (API, RPC, Auth, Storage) or any other origin", async () => {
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
    expect(await sw.fetch(sw.get("https://other.example/assets/index-a.js"))).toBeUndefined();
  });

  it("never handles non-GET requests", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect(await sw.fetch({ ...sw.get("/assets/index-a.js"), method: "POST" })).toBeUndefined();
  });

  it("serves navigations from the network and falls back to the cached shell offline", async () => {
    const sw = loadSw();
    await sw.run("install");
    const online = await sw.fetch(sw.get("/aksoy/menu?gun=2026-12-07", "navigate"));
    expect(await online!.text()).toContain("network");
    sw.setOffline(true);
    const offline = await sw.fetch(sw.get("/aksoy/menu", "navigate"));
    expect(offline!.headers.get("content-type")).toContain("text/html");
    expect(sw.network).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "navigate" }));
  });

  it("serves listed files from the cache without the network (Vary: Origin does not break the match)", async () => {
    const sw = loadSw();
    await sw.run("install");
    sw.network.mockClear();
    const res = await sw.fetch(sw.get("/assets/index-a.js"));
    expect(await res!.text()).toBe("network:/assets/index-a.js");
    expect(sw.network).not.toHaveBeenCalled();
  });

  it("fetches and caches unlisted build files; never caches HTML or error responses", async () => {
    const sw = loadSw();
    await sw.run("install");
    await sw.fetch(sw.get("/assets/later.js"));
    await sw.fetch(sw.get("/assets/missing.js")); // Pages SPA fallback: index.html for a missing file
    await sw.fetch(sw.get("/assets/error.js"));
    const cached = [...sw.store.get("cma-v1")!.keys()];
    expect(cached).toContain(`${ORIGIN}/assets/later.js`);
    expect(cached).not.toContain(`${ORIGIN}/assets/missing.js`);
    expect(cached).not.toContain(`${ORIGIN}/assets/error.js`);
  });

  it("never handles other same-origin URLs that are not listed", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect(await sw.fetch(sw.get("/tenant/assets/other.png"))).toBeUndefined();
    expect(await sw.fetch(sw.get("/sw.js"))).toBeUndefined();
  });
  it("never handles or caches requests with a query string (a QR link's ?q= never reaches Cache Storage)", async () => {
    const sw = loadSw();
    await sw.run("install");
    expect(await sw.fetch(sw.get("/assets/index-a.js?q=qr-token"))).toBeUndefined();
    expect(await sw.fetch(sw.get("/?q=qr-token"))).toBeUndefined();
    const keys = [...sw.store.get("cma-v1")!.keys()];
    expect(keys.filter((k) => new URL(k).search !== "")).toEqual([]);
  });

  it("never writes navigations to the cache, online or offline", async () => {
    const sw = loadSw();
    await sw.run("install");
    const before = [...sw.store.get("cma-v1")!.keys()];
    await sw.fetch(sw.get("/aksoy?q=qr-token", "navigate"));
    sw.setOffline(true);
    await sw.fetch(sw.get("/aksoy?q=qr-token", "navigate"));
    expect([...sw.store.get("cma-v1")!.keys()]).toEqual(before);
  });
});
