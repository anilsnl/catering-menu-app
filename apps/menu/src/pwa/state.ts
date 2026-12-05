// Kurulum ve güncelleme durumu (PWA, #24): ilk yükte küçük bir depo. Ekran parçaları tembel yüklenir.
import { useSyncExternalStore } from "react";
import { markInstalled } from "./policy.ts";

/** Chromium'un `beforeinstallprompt` olayı (standart dışı; tipler DOM kitaplığında yok). */
export type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type PwaState = {
  /** Yakalanan kurulum olayı: "Yükle" sistem penceresini açar. */
  prompt: InstallPromptEvent | null;
  /** Başarılı giriş ya da oturumdaki ilk başarılı seçim oldu (öneri anı). */
  moment: boolean;
  /** Açık sayfa yeni sürümden eski: düğme sayfayı yeniler. */
  reload: (() => void) | null;
};

let state: PwaState = { prompt: null, moment: false, reload: null };
const listeners = new Set<() => void>();
function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const usePwaState = () => useSyncExternalStore(subscribe, () => state);

/** İlk yükte: Chromium'un kendi kurulum çubuğu yerine uygulamanın kartı (öneri anında) gösterilir. */
export function captureInstallEvents(win: Window = window) {
  win.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    set({ prompt: e as InstallPromptEvent });
  });
  win.addEventListener("appinstalled", () => {
    markInstalled(localStorage);
    set({ prompt: null });
  });
}

/** Başarılı giriş ya da ilk başarılı seçim: kurulum önerisinin anı. */
export function installMoment() {
  if (!state.moment) set({ moment: true });
}

/** Sistem penceresi kullanıldı: aynı olay ikinci kez açılamaz. */
export const clearPrompt = () => set({ prompt: null });

export const setStale = (reload: () => void) => set({ reload });
