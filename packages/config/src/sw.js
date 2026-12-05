/* global self, caches, fetch, Request, URL, VERSION, PRECACHE */
// Service worker şablonu (PWA, #24). Bağımlılık yok; build'de `tenantPlugin` başına sürümü ve dosya
// listesini yazar (`const VERSION = "…"; const PRECACHE = [...];`) ve `dist/sw.js` olarak çıkarır.
// Kurallar (docs/architecture.md › PWA):
// - Yalnızca aynı kökenli GET istekleri ele alınır. Supabase (API, RPC, Auth, Storage) ve başka kökenler
//   hiç ele alınmaz: tarayıcı doğrudan ağa gider, oturum token'ı ve kişisel veri önbelleğe girmez.
// - Sayfa gezintisi ağdan (yeni sürüm hemen gelir); ağ yoksa önbellekteki kabuk ("/").
// - Derleme dosyaları önbellekten; listede olmayan `/assets/*` istenince yazılır. HTML (Pages'in eksik
//   dosyaya döndürdüğü index.html) ya da başarısız yanıt varlık adresine yazılmaz.
// - Yeni sürüm kurulunca hemen etkinleşir, eski sürümlerin önbelleği silinir. Açık sayfa eskiyse istemci
//   (`@cma/config/sw-client`) kullanıcıya yenilemeyi önerir.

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
  } else if (PRECACHE.includes(url.pathname) || url.pathname.startsWith("/assets/")) {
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
  // Modül betikleri Origin başlığıyla istenir; sunucu "Vary: Origin" yazarsa kurulumda önbelleğe yazılan
  // kopya eşleşmez ve çevrimdışı açılış bozulur. Derleme dosyaları kökene göre değişmez.
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  const type = response.headers.get("content-type") || "";
  if (response.ok && !type.includes("text/html")) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}
