// Service worker kaydı ve güncelleme akışı (PWA, #24). Tarayıcı modülü; admin ve menü kullanır.
// Yeni sürüm kurulunca hemen etkinleşir (sw.js). Açık sayfanın kodu yeni sürümden eskiyse (giriş betiği
// yeni önbellekte yoksa) kullanıcıya yenileme önerilir; böylece kurulu uygulama eski kabukta takılmaz.
// Gerekçe: docs/architecture.md › PWA

type Container = Pick<ServiceWorkerContainer, "addEventListener"> & {
  controller: unknown;
  register(url: string, options: RegistrationOptions): Promise<{ update(): Promise<unknown> }>;
};
type Doc = Pick<Document, "addEventListener" | "visibilityState"> & {
  querySelector(selector: string): unknown;
};

export type SwClientEnv = {
  container?: Container;
  doc?: Doc;
  caches?: { match(url: string): Promise<unknown> };
  reload?: () => void;
  now?: () => number;
};

export type SwClientOptions = {
  /** Varsayılan `/sw.js`. */
  url?: string;
  /** Açık sayfa yeni sürümden eski: kullanıcıya göster; `reload` sayfayı yeniler. */
  onStale: (reload: () => void) => void;
  /** Eski sayfa arka plana geçince kendiliğinden yenilensin (menü). Admin'de kapalı: kaydedilmemiş form olabilir. */
  reloadWhenHidden?: boolean;
  /** Uygulama öne gelince güncelleme denetimi aralığı. Varsayılan 30 dakika. */
  checkEveryMs?: number;
  /** Testler için. */
  env?: SwClientEnv;
};

type Worker = { state?: string; addEventListener?: (type: "statechange", fn: () => void) => void };

/** Service worker `activated` durumuna geçince (activate kancası, önbellek temizliği bitince). */
function whenActivated(worker: unknown): Promise<void> {
  const w = worker as Worker | null;
  if (!w?.addEventListener || !w.state || w.state === "activated") return Promise.resolve();
  return new Promise((resolve) => {
    w.addEventListener!("statechange", () => {
      if (w.state === "activated" || w.state === "redundant") resolve();
    });
  });
}

/** Sayfanın giriş betiği (index.html'deki modül). */
function entryScript(doc: Doc): string | undefined {
  const el = doc.querySelector('script[type="module"][src]') as { src?: string } | null;
  return el?.src || undefined;
}

export function registerServiceWorker(options: SwClientOptions): void {
  const env = options.env ?? {
    container: typeof navigator !== "undefined" ? navigator.serviceWorker : undefined,
    doc: document,
    caches: typeof caches !== "undefined" ? caches : undefined,
    reload: () => window.location.reload(),
    now: () => Date.now(),
  };
  const { container, doc, reload = () => undefined, now = () => Date.now() } = env;
  if (!container || !doc) return;

  let controller = container.controller;
  let stale = false;
  const every = options.checkEveryMs ?? 30 * 60_000;

  /** Yeni sürümün önbelleğinde bu sayfanın giriş betiği yoksa sayfa eskidir. */
  const isStale = async () => {
    const entry = entryScript(doc);
    if (!entry || !env.caches) return false;
    try {
      return !(await env.caches.match(entry));
    } catch {
      return false;
    }
  };

  container.addEventListener("controllerchange", () => {
    const previous = controller;
    controller = container.controller;
    // İlk kurulum (clients.claim): sayfa zaten bu sürümle açıldı
    if (!previous) return;
    // skipWaiting'de sayfa, yeni sürümün `activate`'i (eski önbelleklerin silinmesi) bitmeden devredilir
    void whenActivated(controller)
      .then(isStale)
      .then((old) => {
        if (!old || stale) return;
        stale = true;
        if (options.reloadWhenHidden && doc.visibilityState === "hidden") reload();
        else options.onStale(reload);
      });
  });

  let lastCheck = now();
  container
    .register(options.url ?? "/sw.js", { scope: "/", updateViaCache: "none" })
    .then((registration) => {
      doc.addEventListener("visibilitychange", () => {
        if (doc.visibilityState === "hidden") {
          if (stale && options.reloadWhenHidden) reload();
          return;
        }
        // Kurulu uygulama arka plandan dönünce sayfa yeniden yüklenmez; güncellemeyi biz denetleriz
        if (now() - lastCheck < every) return;
        lastCheck = now();
        registration.update().catch(() => undefined);
      });
    })
    .catch(() => {
      // Desteklenmiyor, gizli mod ya da engellendi: uygulama service worker olmadan çalışır
    });
}

/**
 * Yeni sürüm yayınlanınca açık sayfanın istediği eski parça artık sunulmaz (Pages eksik dosyaya
 * index.html döner). Vite bunu `vite:preloadError` ile bildirir: sayfa bir kez yenilenir, döngüye girmez.
 */
export function reloadOnStaleChunk(
  env: {
    win?: Pick<Window, "addEventListener"> | EventTarget;
    storage?: Pick<Storage, "getItem" | "setItem">;
    reload?: () => void;
    now?: () => number;
  } = {},
): void {
  const {
    win = window,
    storage = sessionStorage,
    reload = () => window.location.reload(),
    now = () => Date.now(),
  } = env;
  const KEY = "cma.staleChunkReload";
  win.addEventListener("vite:preloadError", (event) => {
    const last = Number(storage.getItem(KEY) ?? 0);
    if (now() - last < 30_000) return;
    storage.setItem(KEY, String(now()));
    event.preventDefault();
    reload();
  });
}
