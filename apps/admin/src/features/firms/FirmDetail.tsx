import { formatFirmCode } from "@cma/supabase/firm-code";
import { Button } from "@cma/ui";
import tenant from "virtual:tenant";
import type { AdminUser } from "../admins/logic.ts";
import type { FirmRow, PackageOption } from "./api.ts";
import { CopyRow } from "./CopyRow.tsx";
import { FirmAdmins } from "./FirmAdmins.tsx";
import { FirmForm } from "./FirmForm.tsx";
import { FirmLogo } from "./FirmLogo.tsx";
import { firmLoginUrl, menuHost, type FirmValue } from "./logic.ts";
import { QrCode } from "./qr/QrCode.tsx";
import { useText } from "./useText.ts";

/**
 * Firma detayı (#15): QR (PNG, A4 afiş), giriş adresi ve firma kodu, alanlar, logo (#23), yetkililer,
 * QR'ı yenile.
 * Yeni firmada yalnızca alanlar; QR token ve kod kayıtta sunucuda üretilir.
 */
export function FirmDetail({
  firm,
  packages,
  activeCount,
  defaultCutoff,
  admins,
  notice,
  save,
  onSaved,
  onPng,
  onPoster,
  onRotate,
  onAddAdmin,
  onNotice,
  onLogo,
}: {
  firm: FirmRow | null;
  packages: readonly PackageOption[];
  activeCount: number;
  defaultCutoff: string | null;
  admins: readonly AdminUser[];
  notice: string;
  save: (value: FirmValue) => Promise<FirmRow>;
  onSaved: (firm: FirmRow) => void;
  onPng: () => void;
  onPoster: () => void;
  onRotate: () => void;
  onAddAdmin: () => void;
  onNotice: (message: string) => void;
  /** Logo seçildi ya da kaldırıldı (`set_firm_logo` başarılı). */
  onLogo: (key: string | null) => void;
}) {
  const { t } = useText();
  const form = (
    <FirmForm
      firm={firm}
      packages={packages}
      activeCount={activeCount}
      defaultCutoff={defaultCutoff}
      save={save}
      onSaved={onSaved}
    />
  );
  if (!firm) return <div className="fm-detail">{form}</div>;

  const url = firmLoginUrl(tenant.domains, firm.slug, firm.qr_token);
  const code = formatFirmCode(firm.short_code);
  return (
    <div className="fm-detail">
      <p role="status" className="fm-notice">
        {notice}
      </p>

      <section className="fm-section fm-qr-section" aria-labelledby="fm-qr-title">
        <h3 id="fm-qr-title" className="visually-hidden">
          {t("admin.firms.qr.title")}
        </h3>
        <div className="fm-qr-card">
          <QrCode
            className="fm-qr"
            value={url}
            label={t("admin.firms.qr.label", { firm: firm.name })}
            logo={tenant.brand.favicon}
          />
        </div>
        <div className="fm-qr-actions">
          <Button variant="primary" onClick={onPng}>
            {t("admin.firms.qr.png")}
          </Button>
          <Button aria-haspopup="dialog" onClick={onPoster}>
            {t("admin.firms.qr.poster")}
          </Button>
        </div>
        <div className="fm-group">
          <CopyRow
            label={t("admin.firms.qr.address")}
            display={`${menuHost(tenant.domains)}/${firm.slug}?q=…`}
            value={url}
            copyLabel={t("admin.firms.qr.copyAddress")}
            onResult={(ok) => onNotice(t(ok ? "admin.firms.qr.copied" : "admin.firms.qr.copyFailed"))}
          />
          <div className="fm-row">
            <span className="fm-row__text">
              <span className="fm-row__label">{t("admin.firms.qr.code")}</span>
              <span className="fm-row__sub">
                {t("admin.firms.qr.codeHint", { host: menuHost(tenant.domains) })}
              </span>
            </span>
            <span className="fm-code">{code}</span>
          </div>
        </div>
      </section>

      <section className="fm-section" aria-labelledby="fm-form-title">
        <h3 id="fm-form-title" className="fm-section__title">
          {t("admin.firms.form.title")}
        </h3>
        {form}
      </section>

      {tenant.features.coBranding ? (
        <FirmLogo firmId={firm.id} firmName={firm.name} logoPath={firm.logo_path} onChange={onLogo} />
      ) : null}

      <FirmAdmins firmId={firm.id} admins={admins} onAdd={onAddAdmin} />

      <section className="fm-section" aria-labelledby="fm-rotate-title">
        <h3 id="fm-rotate-title" className="fm-section__title">
          {t("admin.firms.rotate.title")}
        </h3>
        <p className="secondary fm-section__note">{t("admin.firms.rotate.note")}</p>
        <Button variant="destructive" block aria-haspopup="dialog" onClick={onRotate}>
          {t("admin.firms.rotate.button")}
        </Button>
      </section>
    </div>
  );
}
