// Admin PWA (#24): service worker registration and update notice. Installable on tablets; personal data and
// Supabase requests never reach the cache (sw.js keeps same-origin build files only).
import { registerServiceWorker, reloadOnStaleChunk } from "@cma/config/sw-client";
import { useSyncExternalStore } from "react";

let reload: (() => void) | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Reloads the page if it is older than the new version; null otherwise. */
export const useStaleReload = () => useSyncExternalStore(subscribe, () => reload);

export function startServiceWorker() {
  if (!import.meta.env.PROD) return;
  reloadOnStaleChunk();
  const register = () =>
    registerServiceWorker({
      onStale: (r) => {
        reload = r;
        for (const l of listeners) l();
      },
      // Never reloads in the background: an open form may have unsaved changes
      reloadWhenHidden: false,
    });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
