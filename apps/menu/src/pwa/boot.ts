// İlk yükte çalışır (App.tsx içe aktarır): kurulum olayını yakalar, service worker'ı kaydeder (#24).
import { registerServiceWorker, reloadOnStaleChunk } from "@cma/config/sw-client";
import { captureInstallEvents, setStale } from "./state.ts";

captureInstallEvents();

if (import.meta.env.PROD) {
  reloadOnStaleChunk();
  // Sayfanın kendi dosyaları önce insin; önbelleğe yazma sonra
  const register = () =>
    registerServiceWorker({
      onStale: setStale,
      // Menüde kaydedilmemiş iş yok (seçim anında sunucuya gider): arka plana geçince kendiliğinden yenilenir
      reloadWhenHidden: true,
    });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
