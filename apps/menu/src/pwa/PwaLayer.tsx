// PWA layer above the app (#24): per-firm manifest, offline screen, update notice and install card. The card
// and the iOS guide are lazy-loaded (menu initial load budget).
import { safeStorage } from "@cma/config/storage";
import { useTranslation } from "@cma/i18n/react";
import { Button } from "@cma/ui";
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { syncManifest } from "./manifest.ts";
import { firmSlugFromPath, installPlatform, isStandalone } from "./platform.ts";
import { installOffer } from "./policy.ts";
import { usePwaState } from "./state.ts";
import "./pwa.css";

const InstallCard = lazy(() => import("./install/InstallCard.tsx").then((m) => ({ default: m.InstallCard })));

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);

export function PwaLayer() {
  const { pathname } = useLocation();
  const online = useOnline();
  const { prompt, moment, reload } = usePwaState();
  /** The card was closed in this page load (offered once). */
  const [closed, setClosed] = useState(false);
  /** The "Not now" snooze is checked against page load time (14 days; drift within a page load is irrelevant). */
  const [openedAt] = useState(() => Date.now());

  useEffect(() => syncManifest(pathname), [pathname]);

  const slug = firmSlugFromPath(pathname);
  const offer =
    slug && !closed
      ? installOffer({
          moment,
          standalone: isStandalone(window),
          platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints),
          canPrompt: prompt !== null,
          storage: safeStorage("local"),
          now: openedAt,
        })
      : null;

  return (
    <>
      <div className="pwa-dock" aria-live="polite">
        {offer && slug ? (
          <Suspense fallback={null}>
            <InstallCard offer={offer} slug={slug} onClose={() => setClosed(true)} />
          </Suspense>
        ) : null}
      </div>
      {reload ? <UpdateToast onReload={reload} /> : null}
      <OfflineDialog open={!online} />
    </>
  );
}

function UpdateToast({ onReload }: { onReload: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="pwa-toast glass" role="status">
      <p>{t("menu.pwa.update.ready")}</p>
      <Button variant="primary" onClick={onReload}>
        {t("menu.pwa.update.reload")}
      </Button>
    </div>
  );
}

/**
 * "No connection": a native modal `<dialog>`; the app beneath is inert, so nothing can be selected offline.
 * Closes by itself when the connection returns; Esc does not close it.
 */
function OfflineDialog({ open }: { open: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="pwa-offline"
      aria-labelledby="pwa-offline-title"
      aria-describedby="pwa-offline-body"
      onCancel={(e) => e.preventDefault()}
      onClose={() => {
        // Browsers may not block a second Esc: reopen while still offline
        if (!navigator.onLine) ref.current?.showModal();
      }}
    >
      <div className="pwa-offline__body">
        <span className="pwa-offline__icon" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0" />
            <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
            <path d="M3 3l18 18" strokeLinecap="round" />
          </svg>
        </span>
        <h2 id="pwa-offline-title" className="menu-title">
          {t("menu.pwa.offline.title")}
        </h2>
        <p id="pwa-offline-body" className="secondary">
          {t("menu.pwa.offline.body")}
        </p>
        <Button variant="secondary" onClick={() => window.location.reload()}>
          {t("menu.pwa.offline.retry")}
        </Button>
      </div>
    </dialog>
  );
}
