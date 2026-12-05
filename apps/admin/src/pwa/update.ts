// Admin PWA (#24): service worker kaydı ve güncelleme bildirimi. Tabletlere kurulabilir; kişisel veri ve
// Supabase istekleri önbelleğe girmez (sw.js yalnızca aynı kökenli derleme dosyalarını tutar).
import { registerServiceWorker, reloadOnStaleChunk } from "@cma/config/sw-client";
import { useSyncExternalStore } from "react";

let reload: (() => void) | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Açık sayfa yeni sürümden eskiyse sayfayı yenileyen işlev; değilse null. */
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
      // Arka planda kendiliğinden yenilenmez: açık formda kaydedilmemiş değişiklik olabilir
      reloadWhenHidden: false,
    });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
