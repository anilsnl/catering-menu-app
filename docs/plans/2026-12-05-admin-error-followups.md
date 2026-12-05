# Admin error follow-ups (#211)

Follow-up to #158 from the review of PR #207 (`PASS WITH MINORS`). Scope: the minors and polish items of #211
except item 6 (design canvas artboards), which the main session owns.

## Steps (test first)

1. **Refocus reloads.** e2e: refocusing a loaded tab sends no `profiles` request; refocusing while the load failed
   recovers. Vitest for `reloadsProfile(event, token, previousToken, loadFailed)`. Then track the last access token
   and the failed flag in `AuthProvider` and reload on `SIGNED_IN` only for a new token or after a failure.
2. **Test gaps.** e2e: a late answer to an older request does not win; a password change (`USER_UPDATED`) reloads
   and a failed background reload keeps the panel; a lazy chunk that cannot load; the app-level screen in the
   screenshots; an invalid image key in the menu (card and detail).
3. **Page card dead end.** e2e with blocked `Page-*.js` chunks: Retry shows the card again, "Reload page" recovers.
   Add the secondary button (existing `admin.errors.reload`).
4. **Focus after retry.** e2e with keyboard activation: the error screens focus their heading on mount (also after a
   failed retry); a successful retry focuses the recovered page's heading and announces its title. A marker
   rendered with the feature page bumps the route announcer key, so the announcement waits for the lazy page.
5. **Exit from the app-level error.** e2e: "Sign out" calls `/auth/v1/logout`, clears the stored session and opens
   the sign-in page with a full load.
6. **Polish.** `role="status"` on the shell, home and set-password loading text; the auth error copy mentions a later
   retry, not only the connection; English header comment in `shared/images/index.ts`; `coBranding` checks
   "missing" and "invalid" separately.

## Checks

format, lint, typecheck, Vitest, build, bundle scan, JS budget (admin is close to 200 KB), language, admin e2e on
both projects, the menu spec. Mutations: the refocus rule, the dropped stale response, the menu image helper.
