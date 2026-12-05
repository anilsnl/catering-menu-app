// Install card (#24): the system install prompt on Chromium, a two-step guide on iOS, and a hand-off to Safari
// or Chrome from in-app browsers. Lazy-loaded.
import { safeStorage } from "@cma/config/storage";
import { useTranslation } from "@cma/i18n/react";
import { Button } from "@cma/ui";
import { useId, useState } from "react";
import { manifest } from "virtual:pwa";
import { sessions } from "../../api.ts";
import { intentUrl } from "../platform.ts";
import { markInstalled, snooze, type InstallOffer } from "../policy.ts";
import { clearPrompt, usePwaState } from "../state.ts";
import { IosGuide } from "./IosGuide.tsx";
import "./install.css";

export function InstallCard({
  offer,
  slug,
  onClose,
}: {
  offer: InstallOffer;
  slug: string;
  /** The card is not shown again in this page load. */
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { prompt } = usePwaState();
  const titleId = useId();
  const [guide, setGuide] = useState(false);
  const [copy, setCopy] = useState<"copied" | "copyFailed" | null>(null);
  const firm = sessions.load(slug)?.firm.name;
  // The browser opens the firm's page. The QR token stays on this device and is never put into a link or
  // the clipboard: the other browser asks for the firm code once.
  const href = new URL(`/${encodeURIComponent(slug)}`, window.location.origin).href;
  const icon = manifest.icons.find((i) => i.purpose === "any")?.src;

  const later = () => {
    snooze(safeStorage("local"), Date.now());
    onClose();
  };

  async function install() {
    if (offer === "ios") return setGuide(true);
    if (!prompt) return;
    clearPrompt();
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") markInstalled(safeStorage("local"));
    else snooze(safeStorage("local"), Date.now());
    onClose();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(href);
      setCopy("copied");
    } catch {
      setCopy("copyFailed");
    }
  }

  const webview = offer === "ios-webview" || offer === "android-webview";
  const title = webview ? t("menu.pwa.webview.title") : t("menu.pwa.card.title");
  const body =
    offer === "android-webview"
      ? t("menu.pwa.webview.androidBody")
      : offer === "ios-webview"
        ? t("menu.pwa.webview.iosBody")
        : firm
          ? t("menu.pwa.card.body", { firm })
          : t("menu.pwa.card.bodyNoFirm");

  return (
    <section className="pwa-card glass" aria-labelledby={titleId}>
      <div className="pwa-card__head">
        {icon ? <img className="pwa-card__icon" src={icon} alt="" width={48} height={48} /> : null}
        <div>
          <h2 id={titleId} className="pwa-card__title">
            {title}
          </h2>
          <p className="secondary pwa-card__body">{body}</p>
        </div>
      </div>
      {copy ? (
        <p className="pwa-card__status" role="status">
          {t(`menu.pwa.webview.${copy}`)}
        </p>
      ) : null}
      <div className="pwa-card__actions">
        <Button variant="plain" onClick={later}>
          {t("menu.pwa.card.later")}
        </Button>
        {offer === "android-webview" ? (
          <a className="cma-btn cma-btn--primary cma-btn--md" href={intentUrl(href)} onClick={onClose}>
            {t("menu.pwa.webview.openChrome")}
          </a>
        ) : offer === "ios-webview" ? (
          <Button variant="primary" onClick={() => void copyLink()}>
            {t("menu.pwa.webview.copy")}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void install()}>
            {t("menu.pwa.card.install")}
          </Button>
        )}
      </div>
      {offer === "ios" ? <IosGuide open={guide} onClose={() => setGuide(false)} /> : null}
    </section>
  );
}
