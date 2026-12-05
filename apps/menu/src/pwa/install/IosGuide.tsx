// iOS "Add to Home Screen" guide (#24): Safari has no programmatic install. Two steps; the illustrations are
// this project's own SVG/CSS (no Apple artwork is copied), labels come from the dictionary.
import { useTranslation } from "@cma/i18n/react";
import { Button, GlassPanel } from "@cma/ui";

const icon = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor" } as const;

/** Share: an arrow rising out of an open box. */
function ShareGlyph() {
  return (
    <svg {...icon} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17.5 10H16" />
    </svg>
  );
}

/** Add to Home Screen: a rounded square with a plus. */
function AddGlyph() {
  return (
    <svg {...icon} strokeWidth="1.8" strokeLinecap="round">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg {...icon} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

function Dots() {
  return (
    <svg {...icon} stroke="none" fill="currentColor">
      <circle cx="6" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="18" cy="12" r="1.8" />
    </svg>
  );
}

export function IosGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <GlassPanel
      open={open}
      onClose={onClose}
      variant="sheet"
      title={t("menu.pwa.ios.title")}
      closeLabel={t("common.close")}
      footer={
        <Button variant="primary" size="lg" block onClick={onClose}>
          {t("menu.pwa.ios.done")}
        </Button>
      }
    >
      <p className="secondary">{t("menu.pwa.ios.intro")}</p>
      <ol className="pwa-steps">
        <li className="pwa-step">
          {/* Safari's bottom bar: Share highlighted; the ••• menu on iOS 26 */}
          <div className="pwa-mock pwa-mock--bar" aria-hidden="true">
            <span className="pwa-mock__icon">
              <Chevron back />
            </span>
            <span className="pwa-mock__address" />
            <span className="pwa-mock__icon pwa-mock__icon--hit">
              <ShareGlyph />
            </span>
            <span className="pwa-mock__icon pwa-mock__icon--alt">
              <Dots />
            </span>
          </div>
          <p className="pwa-step__text">{t("menu.pwa.ios.step1")}</p>
          <p className="secondary pwa-step__hint">{t("menu.pwa.ios.step1Hint")}</p>
        </li>
        <li className="pwa-step">
          {/* Share sheet: the "Add to Home Screen" row highlighted */}
          <div className="pwa-mock pwa-mock--sheet" aria-hidden="true">
            <span className="pwa-mock__row">
              <span className="pwa-mock__line" />
              <span className="pwa-mock__icon">
                <Chevron />
              </span>
            </span>
            <span className="pwa-mock__row pwa-mock__row--hit">
              <span>{t("menu.pwa.ios.addToHome")}</span>
              <span className="pwa-mock__icon">
                <AddGlyph />
              </span>
            </span>
          </div>
          <p className="pwa-step__text">{t("menu.pwa.ios.step2")}</p>
          <p className="secondary pwa-step__hint">{t("menu.pwa.ios.step2Hint")}</p>
        </li>
      </ol>
    </GlassPanel>
  );
}
