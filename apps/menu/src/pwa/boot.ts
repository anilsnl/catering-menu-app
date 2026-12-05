// Runs on first load (imported by App.tsx): captures the install event and registers the service worker (#24).
import { registerServiceWorker, reloadOnStaleChunk } from "@cma/config/sw-client";
import { appUpdated, captureInstallEvents, setStale } from "./state.ts";

captureInstallEvents();

if (import.meta.env.PROD) {
  // With storage blocked the "reload once" guard cannot persist: the update notice offers the reload instead
  reloadOnStaleChunk({ offerReload: setStale });
  // Let the page load its own files first; precaching comes after
  const register = () =>
    registerServiceWorker({
      onStale: setStale,
      onUpdated: appUpdated,
      // The menu has no unsaved work (a selection is sent at once): reload by itself when in the background
      reloadWhenHidden: true,
    });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
