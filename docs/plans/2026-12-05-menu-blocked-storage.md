# Menu: survive blocked browser storage (#166)

With "Block all cookies" (Safari, Chrome) or a managed-device policy, reading `window.localStorage` or
`window.sessionStorage` throws `SecurityError`. The menu read both at module load (`api.ts`, `sw-client`'s default
parameter) and during render (`PwaLayer`), so the app never mounted. The owner requires Safari to work.

## Design

1. One helper, `@cma/config/storage › safeStorage("local" | "session")`. It opens the storage once per kind, probes
   it with a write, and returns a store whose `getItem`/`setItem`/`removeItem` never throw. When the storage is
   blocked, values live in memory for the page's lifetime (`persistent: false`); a write that fails later (quota)
   keeps that value in memory too. `guardStorage(open)` is the testable core.
2. The guard in `@cma/i18n` (`browserStorage()`) moves to this helper instead of being copied (#138): `createI18n`
   takes `storage` as a required option; admin and menu pass `safeStorage("local")`, the landing build keeps its
   no-op store. `@cma/i18n` gains no dependency.
3. Every storage access in the menu and the packages it imports goes through the helper: `api.ts` (sessions and
   QR token), `PwaLayer` and `state.ts` and `InstallCard` (install offer), `sw-client › reloadOnStaleChunk`
   (default), `i18n.ts` (locale preference). `session.ts` keeps its injected stores, which now never throw.
   `registerServiceWorker` reads `navigator.serviceWorker` and `caches` defensively: Chromium throws `SecurityError`
   from those getters when site data is blocked.
4. Sign-in and selection work for the page's lifetime. "Remember me" cannot persist: the switch is disabled and its
   hint explains why (`menu-storage` dictionary), and `p_remember` is false, so the server issues the short
   session. After a reload the QR token is gone, so the firm code page shows a variant of its text that says why
   it asks again instead of "you only need to type it once".

## Review follow-up (panel report 2026-12-05)

- `reloadOnStaleChunk`: with non-persistent storage the "reload once" timestamp would not survive the reload, so
  the page offers the reload (`offerReload`, the menu's update notice) instead of reloading by itself.
- `installOffer` returns null when the device storage is not persistent.
- The explanation is a note of its own under the disabled switch and the submit button's description (a disabled
  switch leaves the tab order). The switch label uses one level of dimming, scoped to the menu (`.menu-remember`),
  so the shared disabled style is unchanged elsewhere.
- Copy: closing or reloading loses the sign-in; both texts say how to allow site data.
- `p_remember` is `remember && canRemember`.

## Tests

- Vitest: `guardStorage` with a getter that throws, a probe write that throws, a quota error on a later write;
  `safeStorage` returns one instance per kind; `reloadOnStaleChunk` with a throwing `sessionStorage` global; `registerServiceWorker` with throwing
  `navigator.serviceWorker` and `caches` getters; the
  session store on blocked stores.
- Playwright (`blocked-storage.spec.ts`): an init script makes both getters throw `SecurityError`; the login page
  mounts without page errors, the switch is disabled with the explanation, sign-in sends `p_remember: false`, a
  selection is saved, a reload asks for the firm code with the storage variant; axe, 390 px and screenshots.
