import { createContext, useContext, useEffect } from "react";

/**
 * Moves focus to the heading of a screen that replaced the content in place (an error screen), so keyboard and
 * screen reader users are not left on `<body>` after the button they used disappears.
 */
export function useFocusHeadingOnMount() {
  useEffect(() => {
    const h1 = document.querySelector<HTMLElement>("main h1");
    if (!h1) return;
    if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
    h1.focus();
  }, []);
}

/**
 * In-place recovery (a successful retry) is announced like a route change: the route announcer reads the new
 * page's title and moves focus to its heading. `expect` marks a recovery as pending (an error is on screen, or a
 * retry starts); `pageShown` is called by a marker committed together with the feature page, so the announcement
 * waits for the page (and its lazy chunk) instead of reading the error screen's title. `cancel` drops it.
 */
export type Recovery = { expect: () => void; cancel: () => void; pageShown: () => void };
const RecoveryContext = createContext<Recovery>({
  expect: () => undefined,
  cancel: () => undefined,
  pageShown: () => undefined,
});
export const RecoveryProvider = RecoveryContext.Provider;
export const useRecovery = () => useContext(RecoveryContext);

/**
 * While the auth state is `error`, the next feature page shown is a recovery. Marked on the error itself: effects
 * run child-first, so the page's marker can commit before this effect sees `ready`.
 */
export function useAuthRecovery(status: string, recovery: Recovery) {
  useEffect(() => {
    if (status === "error") recovery.expect();
    else if (status === "signedOut") recovery.cancel();
  }, [status, recovery]);
}

/** Rendered after a feature page inside its boundary: commits only when the page itself rendered. */
export function RecoveredPageMarker() {
  const { pageShown } = useRecovery();
  useEffect(pageShown, [pageShown]);
  return null;
}
