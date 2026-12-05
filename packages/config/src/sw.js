/* global self, caches, fetch, Request, URL, VERSION, PRECACHE */
// Service worker template (PWA, #24). No dependencies. At build time `tenantPlugin` prepends the version and the
// file list (`const VERSION = "…"; const PRECACHE = [...];`) and emits the result as `dist/sw.js`.
// Rules (docs/architecture.md › PWA):
// - Only same-origin GET requests are handled. Supabase (API, RPC, Auth, Storage) and other origins are never
//   handled: the browser goes straight to the network, so session tokens and personal data never reach the cache.
// - Navigations go to the network (a new version arrives at once); offline, the cached shell ("/") is served.
//   Navigation responses are never written to the cache.
// - Build files are served from the cache; an unlisted `/assets/*` file is cached on first use. HTML (Pages
//   answers a missing file with index.html) and failed responses are never cached. Requests with a query string
//   are not handled, so no URL with a query (such as a QR link's `?q=`) ever becomes a cache key.
// - A new version activates at once and deletes older caches. If the open page is older than the new version,
//   the client (`@cma/config/sw-client`) offers a reload.

const CACHE = `cma-${VERSION}`;
const SHELL = "/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("cma-") && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
  } else if (!url.search && (PRECACHE.includes(url.pathname) || url.pathname.startsWith("/assets/"))) {
    event.respondWith(fromCache(request));
  }
});

async function navigate(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const shell = await (await caches.open(CACHE)).match(SHELL, { ignoreVary: true });
    if (shell) return shell;
    throw error;
  }
}

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  // Module scripts are requested with an Origin header; if the server sends "Vary: Origin", the copy cached at
  // install time would not match and offline launch would break. Build files do not vary by origin.
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  const type = response.headers.get("content-type") || "";
  if (response.ok && !type.includes("text/html")) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}
