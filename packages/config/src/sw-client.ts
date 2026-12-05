// Service worker registration and update flow (PWA, #24). Browser module used by admin and menu.
// A new version activates as soon as it is installed (sw.js). If the open page's code is older than the new
// version (its entry script is not in the new cache), the user is offered a reload, so an installed app never
// stays stuck on an old shell. Rationale: docs/architecture.md › PWA.
import { safeStorage, type SafeStorage } from "./storage.ts";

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
  /** Defaults to `/sw.js`. */
  url?: string;
  /** The open page is older than the new version: tell the user; `reload` reloads the page. */
  onStale: (reload: () => void) => void;
  /**
   * A new version took over the page and finished activating (not called on the first install). The page's code
   * may still be current; data it loaded earlier may not be (menu refetches its week, #167).
   */
  onUpdated?: () => void;
  /** Reload a stale page by itself when it goes to the background (menu). Off in admin: a form may be unsaved. */
  reloadWhenHidden?: boolean;
  /** Minimum interval between update checks when the app comes to the foreground. Defaults to 30 minutes. */
  checkEveryMs?: number;
  /** For tests. */
  env?: SwClientEnv;
};

type Worker = { state?: string; addEventListener?: (type: "statechange", fn: () => void) => void };

/** Resolves once the worker is `activated` (its activate handler, including cache cleanup, has finished). */
function whenActivated(worker: unknown): Promise<void> {
  const w = worker as Worker | null;
  if (!w?.addEventListener || !w.state || w.state === "activated") return Promise.resolve();
  return new Promise((resolve) => {
    w.addEventListener!("statechange", () => {
      if (w.state === "activated" || w.state === "redundant") resolve();
    });
  });
}

/** The page's entry script (the module in index.html). */
function entryScript(doc: Doc): string | undefined {
  const el = doc.querySelector('script[type="module"][src]') as { src?: string } | null;
  return el?.src || undefined;
}

/**
 * Reads a browser global that may throw: with site data blocked ("Block all cookies", #166) Chromium throws
 * `SecurityError` from the `navigator.serviceWorker` and `caches` getters.
 */
function tryRead<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

export function registerServiceWorker(options: SwClientOptions): void {
  const env = options.env ?? {
    container: tryRead(() => navigator.serviceWorker),
    doc: document,
    caches: tryRead(() => caches),
    reload: () => window.location.reload(),
    now: () => Date.now(),
  };
  const { container, doc, reload = () => undefined, now = () => Date.now() } = env;
  if (!container || !doc) return;

  let controller = container.controller;
  let stale = false;
  const every = options.checkEveryMs ?? 30 * 60_000;

  /** The page is stale if its entry script is not in the new version's cache. */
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
    // First install (clients.claim): the page already runs this version
    if (!previous) return;
    // With skipWaiting the page is handed over before the new version's `activate` (old cache deletion) ends
    void whenActivated(controller)
      .then(() => {
        options.onUpdated?.();
        return isStale();
      })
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
        // An installed app returning from the background does not reload the page; check for updates ourselves
        if (now() - lastCheck < every) return;
        lastCheck = now();
        registration.update().catch(() => undefined);
      });
    })
    .catch(() => {
      // Unsupported, private mode or blocked: the app works without a service worker
    });
}

/**
 * After a release, an old chunk requested by an open page is no longer served (Pages answers a missing file
 * with index.html). Vite reports this as `vite:preloadError`: reload once, never in a loop. The "once" guard is a
 * timestamp in `sessionStorage`; when the browser blocks storage (#166) the guard cannot survive the reload, so
 * the page offers the reload (`offerReload`, the update notice) instead of reloading by itself.
 */
export function reloadOnStaleChunk(
  env: {
    win?: Pick<Window, "addEventListener"> | EventTarget;
    storage?: Pick<SafeStorage, "getItem" | "setItem" | "persistent">;
    reload?: () => void;
    /** Shows a reload offer; used when `storage` cannot persist. Without it the error is left to the app. */
    offerReload?: (reload: () => void) => void;
    now?: () => number;
  } = {},
): void {
  const {
    win = window,
    storage = safeStorage("session"),
    reload = () => window.location.reload(),
    offerReload,
    now = () => Date.now(),
  } = env;
  const KEY = "cma.staleChunkReload";
  win.addEventListener("vite:preloadError", (event) => {
    if (!storage.persistent) return offerReload?.(reload);
    const last = Number(storage.getItem(KEY) ?? 0);
    if (now() - last < 30_000) return;
    storage.setItem(KEY, String(now()));
    event.preventDefault();
    reload();
  });
}
