// When and how to offer installing (PWA, #24). Pure; stays small in the initial load.
import type { InstallPlatform } from "./platform.ts";

/** Days the offer stays hidden after "Not now". */
export const INSTALL_SNOOZE_DAYS = 14;
const SNOOZE_KEY = "cma.install.snoozeUntil";
const DONE_KEY = "cma.install.done";

type Store = Pick<Storage, "getItem" | "setItem">;
/** `safeStorage("local")`: `persistent` is false when the browser blocks storage (#166). */
type DeviceStore = Store & { readonly persistent: boolean };

/** The card's kind: system prompt, iOS guide or a way out of an in-app browser. */
export type InstallOffer = "prompt" | "ios" | "ios-webview" | "android-webview";

export function installOffer({
  moment,
  standalone,
  platform,
  canPrompt,
  storage,
  now,
}: {
  /** A successful sign-in or the first successful selection happened. */
  moment: boolean;
  standalone: boolean;
  platform: InstallPlatform;
  /** `beforeinstallprompt` was captured. */
  canPrompt: boolean;
  storage: DeviceStore;
  now: number;
}): InstallOffer | null {
  if (!moment || standalone) return null;
  // Blocked storage: an installed app could not remember the user, and "Not now" would not last past the page
  if (!storage.persistent) return null;
  if (storage.getItem(DONE_KEY)) return null;
  if (now < Number(storage.getItem(SNOOZE_KEY) ?? 0)) return null;
  if (platform !== "other") return platform;
  return canPrompt ? "prompt" : null;
}

/** "Not now" was chosen or the system prompt was dismissed. */
export function snooze(storage: Store, now: number): void {
  storage.setItem(SNOOZE_KEY, String(now + INSTALL_SNOOZE_DAYS * 86_400_000));
}

/** Installed (`appinstalled` or accepted in the system prompt): never offered again. */
export function markInstalled(storage: Store): void {
  storage.setItem(DONE_KEY, "1");
}
