// Install and update state (PWA, #24): a small store in the initial load. The UI pieces are lazy-loaded.
import { safeStorage } from "@cma/config/storage";
import { useSyncExternalStore } from "react";
import { markInstalled } from "./policy.ts";

/** Chromium's `beforeinstallprompt` event (non-standard; not in the DOM typings). */
export type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type PwaState = {
  /** The captured install event: "Install" opens the system prompt with it. */
  prompt: InstallPromptEvent | null;
  /** A successful sign-in or the first successful selection happened (the moment to offer installing). */
  moment: boolean;
  /** The open page is older than the new version: the button reloads it. */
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

/** On first load: the app's own card (at the right moment) replaces Chromium's install bar. */
export function captureInstallEvents(win: Window = window) {
  win.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    set({ prompt: e as InstallPromptEvent });
  });
  win.addEventListener("appinstalled", () => {
    markInstalled(safeStorage("local"));
    set({ prompt: null });
  });
}

/** A successful sign-in or first successful selection: the moment to offer installing. */
export function installMoment() {
  if (!state.moment) set({ moment: true });
}

/** The system prompt was used: the same event cannot prompt twice. */
export const clearPrompt = () => set({ prompt: null });

export const setStale = (reload: () => void) => set({ reload });

const updateListeners = new Set<() => void>();

/** A new service worker version took over (sw-client `onUpdated`): the menu refetches its week (#167). */
export function appUpdated() {
  for (const l of updateListeners) l();
}

/** Subscribes to `appUpdated`; returns the unsubscribe function. */
export function onAppUpdated(listener: () => void): () => void {
  updateListeners.add(listener);
  return () => void updateListeners.delete(listener);
}
