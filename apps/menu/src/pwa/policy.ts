// "Yükle" önerisinin kuralı (PWA, #24): ne zaman, hangi biçimde. Saf; ilk yükte küçük kalır.
import type { InstallPlatform } from "./platform.ts";

/** "Şimdi değil" sonrası öneri bu kadar gün gösterilmez. */
export const INSTALL_SNOOZE_DAYS = 14;
const SNOOZE_KEY = "cma.install.snoozeUntil";
const DONE_KEY = "cma.install.done";

type Store = Pick<Storage, "getItem" | "setItem">;

/** Kartın biçimi: sistem penceresi, iOS rehberi ya da uygulama içi tarayıcıdan çıkış. */
export type InstallOffer = "prompt" | "ios" | "ios-webview" | "android-webview";

export function installOffer({
  moment,
  standalone,
  platform,
  canPrompt,
  storage,
  now,
}: {
  /** Başarılı giriş ya da oturumdaki ilk başarılı seçim oldu. */
  moment: boolean;
  standalone: boolean;
  platform: InstallPlatform;
  /** `beforeinstallprompt` yakalandı. */
  canPrompt: boolean;
  storage: Store;
  now: number;
}): InstallOffer | null {
  if (!moment || standalone) return null;
  if (storage.getItem(DONE_KEY)) return null;
  if (now < Number(storage.getItem(SNOOZE_KEY) ?? 0)) return null;
  if (platform !== "other") return platform;
  return canPrompt ? "prompt" : null;
}

/** "Şimdi değil" ya da sistem penceresinde vazgeçildi. */
export function snooze(storage: Store, now: number): void {
  storage.setItem(SNOOZE_KEY, String(now + INSTALL_SNOOZE_DAYS * 86_400_000));
}

/** Kuruldu (`appinstalled` ya da sistem penceresinde kabul): bir daha önerilmez. */
export function markInstalled(storage: Store): void {
  storage.setItem(DONE_KEY, "1");
}
