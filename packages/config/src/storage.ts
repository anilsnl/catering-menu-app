// Web Storage that never throws (#166). Browser module used by admin and menu.
// Reading `window.localStorage` or `window.sessionStorage` throws `SecurityError` when the browser blocks site data
// ("Block all cookies" in Safari or Chrome, some managed devices), and `setItem` throws when the quota is full or
// zero. Apps reach storage only through `safeStorage`, so they keep working: values then live in memory for the
// page's lifetime. Rationale: docs/architecture.md › Menu sign-in.

export type StorageKind = "local" | "session";

/** The part of the Web Storage API the apps use. None of the methods throws. */
export type SafeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem"> & {
  /** False when the browser refused the storage: values are kept in memory and lost when the page closes. */
  readonly persistent: boolean;
};

const PROBE_KEY = "cma.storage-probe";

/**
 * Opens a storage through `open` and guards every call. A storage that cannot be read or written at open time is
 * replaced by memory. A write that fails later keeps that one value in memory, so the page still sees it.
 */
export function guardStorage(open: () => Storage): SafeStorage {
  const memory = new Map<string, string>();
  let real: Storage | null = null;
  try {
    const candidate = open();
    candidate.setItem(PROBE_KEY, "1");
    candidate.removeItem(PROBE_KEY);
    real = candidate;
  } catch {
    // Blocked, zero quota or no Web Storage in this runtime: memory only
  }

  return {
    persistent: real !== null,
    getItem(key) {
      const kept = memory.get(key);
      if (kept !== undefined) return kept;
      try {
        return real?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      if (real) {
        try {
          real.setItem(key, value);
          memory.delete(key);
          return;
        } catch {
          // Quota full or access revoked: keep the value for this page load
        }
      }
      memory.set(key, value);
    },
    removeItem(key) {
      memory.delete(key);
      try {
        real?.removeItem(key);
      } catch {
        // Nothing that could be removed was stored
      }
    },
  };
}

const opened = new Map<StorageKind, SafeStorage>();

/**
 * `localStorage` ("local") or `sessionStorage` ("session"), or an in-memory stand-in when the browser blocks it.
 * Each kind is opened once per page, so every caller shares the same values.
 */
export function safeStorage(kind: StorageKind): SafeStorage {
  let store = opened.get(kind);
  if (!store) {
    store = guardStorage(() => (kind === "local" ? globalThis.localStorage : globalThis.sessionStorage));
    opened.set(kind, store);
  }
  return store;
}
