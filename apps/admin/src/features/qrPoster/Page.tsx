import { useTranslation } from "@cma/i18n/react";
import { formatFirmCode } from "@cma/supabase/firm-code";
import { Button, GlassCard, StatusPill } from "@cma/ui";
import { useEffect, useState } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { useSelectedFirm } from "../../layout/useSelectedFirm.ts";
import { supabase } from "../../supabase.ts";
import { CopyRow } from "../firms/CopyRow.tsx";
import "../firms/firms.css";
import { FirmLogo } from "../firms/FirmLogo.tsx";
import { firmLoginUrl, menuHost } from "../firms/logic.ts";
import { PosterView } from "../firms/poster/PosterView.tsx";
import "./qrPoster.css";

type PosterRow = {
  id: string;
  name: string;
  slug: string;
  qr_token: string;
  short_code: string;
  logo_path: string | null;
  is_active: boolean;
};
type State = { key: string; row: PosterRow | null } | { key: string; error: true };

/**
 * QR afişi (#77, firma yetkilisi): seçili firmanın (`useSelectedFirm`) afişi; yazdır / PDF, PNG, adres ve kod.
 * Satır RLS'ten gelir: yetkili yalnızca kendi firmalarını okur (pgTAP: firm_short_code.test.sql).
 *
 * Firma logosu (#23) da burada yüklenir: logo çalışanın gördüğü markadır (menü rozeti ve afiş), sonucu
 * yandaki afişte hemen görünür. Çalışanlarım ekranı catering yöneticisiyle ortak bir veri ekranıdır.
 * Yükleme `firm-logos/<kendi firması>/` altına ve `set_firm_logo` ile; ikisinin yetkisi de veritabanında.
 */
export default function QrPosterPage() {
  const { t } = useTranslation();
  const { firm } = useSelectedFirm();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const [notice, setNotice] = useState("");
  const key = `${firm?.id ?? ""}|${attempt}`;

  useEffect(() => {
    if (!firm) return;
    let live = true;
    void supabase
      .from("firms")
      .select("id, name, slug, qr_token, short_code, logo_path, is_active")
      .eq("id", firm.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!live) return;
        setState(error ? { key, error: true } : { key, row: data });
      });
    return () => {
      live = false;
    };
  }, [firm, key]);

  const header = <PageHeader title={t("admin.nav.qrPoster")} eyebrow={firm?.name} />;
  if (!firm) {
    return (
      <>
        {header}
        <GlassCard padding="md" className="admin-notice">
          <p>{t("admin.qrPoster.noFirm")}</p>
        </GlassCard>
      </>
    );
  }
  const current = state?.key === key ? state : null;
  if (!current) {
    return (
      <>
        {header}
        <p className="admin-loading" role="status">
          {t("common.loading")}
        </p>
      </>
    );
  }
  if ("error" in current || !current.row) {
    return (
      <>
        {header}
        <GlassCard padding="md" className="admin-notice">
          <p role="alert">{t("admin.qrPoster.errors.load")}</p>
          <Button onClick={() => setAttempt((n) => n + 1)}>{t("common.retry")}</Button>
        </GlassCard>
      </>
    );
  }

  const row = current.row;
  const url = firmLoginUrl(tenant.domains, row.slug, row.qr_token);
  return (
    <>
      {header}
      <div className="qpp-layout">
        <GlassCard padding="lg" className="qpp-info">
          <p className="secondary">{t("admin.qrPoster.intro")}</p>
          {!row.is_active ? <StatusPill tone="warning">{t("admin.qrPoster.inactive")}</StatusPill> : null}
          <div className="fm-group">
            <CopyRow
              label={t("admin.firms.qr.address")}
              display={`${menuHost(tenant.domains)}/${row.slug}?q=…`}
              value={url}
              copyLabel={t("admin.firms.qr.copyAddress")}
              onResult={(ok) => setNotice(t(ok ? "admin.firms.qr.copied" : "admin.firms.qr.copyFailed"))}
            />
            <div className="fm-row">
              <span className="fm-row__text">
                <span className="fm-row__label">{t("admin.firms.qr.code")}</span>
                <span className="fm-row__sub">
                  {t("admin.firms.qr.codeHint", { host: menuHost(tenant.domains) })}
                </span>
              </span>
              <span className="fm-code">{formatFirmCode(row.short_code)}</span>
            </div>
          </div>
          <p className="secondary qpp-note">{t("admin.qrPoster.renewNote")}</p>
          <p role="status" className="fm-notice">
            {notice}
          </p>
          {tenant.features.coBranding ? (
            <FirmLogo
              key={row.id}
              firmId={row.id}
              firmName={row.name}
              logoPath={row.logo_path}
              headingLevel={2}
              onChange={(logo_path) =>
                setState((s) => (s && "row" in s && s.row ? { ...s, row: { ...s.row, logo_path } } : s))
              }
            />
          ) : null}
        </GlassCard>
        <PosterView firm={row} onNotice={setNotice} />
      </div>
    </>
  );
}
