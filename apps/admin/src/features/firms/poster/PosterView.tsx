import { useTranslation } from "@cma/i18n/react";
import { Button, SegmentedControl } from "@cma/ui";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import tenant from "virtual:tenant";
import { firmLoginUrl } from "../logic.ts";
import { download, qrPng } from "../qr/png.ts";
import { Poster, type PosterFirm, type PosterT } from "./Poster.tsx";
import "./poster.css";
import printCss from "./print.css?url";

/** Dilin kendi dilindeki adı: "Türkçe", "English". */
const nativeName = (code: string) => {
  try {
    const n = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
    return n.charAt(0).toLocaleUpperCase(code) + n.slice(1);
  } catch {
    return code;
  }
};

/**
 * Baskı stili yalnızca afiş açıkken bağlı: başka ekranların yazdırmasını (çıktılar) etkilemesin.
 * CSP `style-src 'self'`: satır içi `<style>` yerine aynı kökenden dosya.
 */
function usePrintStylesheet() {
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = printCss;
    link.dataset.qpPrint = "";
    document.head.append(link);
    return () => link.remove();
  }, []);
}

/**
 * Afiş önizlemesi ve eylemleri (#15 catering Firmalar, #77 firma yetkilisi "QR afişi"). Afiş dili tenant
 * dillerinden seçilir. "Yazdır / PDF olarak kaydet" tarayıcı yazdırmasıdır; kâğıda giden kopya `body`
 * altında ayrı durur ve yalnızca baskıda görünür (print.css).
 */
export function PosterView({ firm, onNotice }: { firm: PosterFirm; onNotice?: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const ui = i18n.resolvedLanguage ?? i18n.language;
  const locales = tenant.i18n.locales;
  const [lang, setLang] = useState<string>(() =>
    (locales as readonly string[]).includes(ui) ? ui : tenant.i18n.defaultLocale,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  usePrintStylesheet();

  const tp = useMemo<PosterT>(() => i18n.getFixedT(lang) as unknown as PosterT, [i18n, lang]);
  const url = firmLoginUrl(tenant.domains, firm.slug, firm.qr_token);

  async function savePng() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      download(await qrPng(url, { logo: tenant.brand.favicon }), `${firm.slug}-qr.png`);
      onNotice?.(t("admin.firms.poster.pngSaved"));
    } catch {
      setError(t("admin.firms.poster.pngError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="qp-view">
      <div className="qp-actions">
        {locales.length > 1 ? (
          <SegmentedControl
            label={t("admin.firms.poster.language")}
            showLabel
            options={locales.map((l) => ({ value: l, label: nativeName(l), lang: l }))}
            value={lang}
            onChange={setLang}
          />
        ) : null}
        <div className="qp-actions__buttons">
          <Button variant="primary" onClick={() => window.print()}>
            {t("admin.firms.poster.print")}
          </Button>
          <Button onClick={() => void savePng()} aria-disabled={busy || undefined}>
            {t("admin.firms.poster.png")}
          </Button>
        </div>
        <p className="secondary qp-actions__hint">{t("admin.firms.poster.printHint")}</p>
        {error ? (
          <p role="alert" className="qp-error">
            {error}
          </p>
        ) : null}
      </div>
      <figure className="qp-preview" aria-label={t("admin.firms.poster.preview", { firm: firm.name })}>
        <Poster firm={firm} url={url} lang={lang} t={tp} />
      </figure>
      {createPortal(
        <div className="qp-print" aria-hidden="true">
          <Poster firm={firm} url={url} lang={lang} t={tp} />
        </div>,
        document.body,
      )}
    </div>
  );
}
