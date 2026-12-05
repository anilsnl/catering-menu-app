import { formatFirmCode } from "@cma/supabase/firm-code";
import { imageUrl, logoBackdrop } from "@cma/supabase/images";
import tenant from "virtual:tenant";
import { menuHost } from "../logic.ts";
import { QrCode } from "../qr/QrCode.tsx";

export type PosterFirm = {
  name: string;
  slug: string;
  qr_token: string;
  short_code: string;
  logo_path?: string | null;
};

/** Afiş metinleri afiş dilinde (`i18n.getFixedT(dil)`); arayüz dilinden bağımsız. */
export type PosterT = (key: string, options?: Record<string, unknown>) => string;

const STEPS = ["scan", "login", "pick"] as const;

/**
 * A4 QR afişi (#15, #77): açık zemin, tenant markası, firma adı, ≥ 8 cm QR (baskıda 95 mm), üç adım ve
 * QR okutamayanlar için adres + firma kodu. Ölçüler `em` cinsinden: baskıda 1em = 4 mm (52,5em = 210 mm),
 * ekranda kapsayıcının genişliğine göre ölçeklenir (poster.css). Firmanın logosu varsa ve co-branding
 * açıksa (#23) firma satırının üstünde; açık zeminde okunmayan logo koyu kapsülde.
 */
export function Poster({ firm, url, lang, t }: { firm: PosterFirm; url: string; lang: string; t: PosterT }) {
  const k = (key: string, o?: Record<string, unknown>) => t(`admin.firms.poster.${key}`, o);
  const logo = tenant.features.coBranding && firm.logo_path ? firmLogoUrl(firm.logo_path) : null;
  return (
    <div className="qp-sheet" lang={lang}>
      <div className="qp-glow" aria-hidden="true" />
      <div className="qp-head">
        {tenant.brand.logo ? (
          <img className="qp-logo" src={tenant.brand.logo} alt={tenant.name} />
        ) : (
          <span className="qp-brand">{tenant.name}</span>
        )}
      </div>

      <div className="qp-hero">
        {logo && firm.logo_path ? (
          <span
            className={
              logoBackdrop(firm.logo_path) === "dark" ? "qp-firm-logo qp-firm-logo--dark" : "qp-firm-logo"
            }
          >
            <img src={logo} alt={k("logo", { firm: firm.name })} />
          </span>
        ) : null}
        <p className="qp-eyebrow">{k("for", { firm: firm.name })}</p>
        <p className="qp-title">{k("headline")}</p>
        <p className="qp-lead">{k("lead")}</p>
      </div>

      <div className="qp-qr-card">
        <QrCode
          className="qp-qr"
          value={url}
          label={k("qrLabel", { firm: firm.name })}
          logo={tenant.brand.favicon}
        />
      </div>

      <ol className="qp-steps">
        {STEPS.map((s, i) => (
          <li key={s} className="qp-step">
            <span className="qp-step__no" aria-hidden="true">
              {i + 1}
            </span>
            <span className="qp-step__title">{k(`steps.${s}.title`)}</span>
            <span className="qp-step__body">{k(`steps.${s}.body`)}</span>
          </li>
        ))}
      </ol>

      <p className="qp-foot">
        <span className="qp-foot__ask">{k("noScan")}</span>{" "}
        <span className="qp-foot__item">
          {k("typeAddress")} <strong className="qp-foot__value">{menuHost(tenant.domains)}</strong>
        </span>
        <span className="qp-foot__sep" aria-hidden="true">
          ·
        </span>
        <span className="qp-foot__item">
          {k("code")}{" "}
          <strong className="qp-foot__value qp-foot__code">{formatFirmCode(firm.short_code)}</strong>
        </span>
      </p>
    </div>
  );
}

function firmLogoUrl(key: string): string | null {
  try {
    return imageUrl(tenant.supabase.url, "firm-logos", key, 400);
  } catch {
    return null;
  }
}
