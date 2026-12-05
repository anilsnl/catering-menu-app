import { useTranslation } from "@cma/i18n/react";
import { useState } from "react";
import tenant from "virtual:tenant";
import { cateringMark, firmBadge } from "../coBranding.ts";
import "./brand.css";

/**
 * Catering markası, menünün ana markası (#23). Koyu zemin logosu; yoksa açık zemin logosu açık kapsülde;
 * o da yoksa ad. Giriş ekranlarında büyük (`lg`), seçim ekranının başlığında küçük.
 */
export function CateringBrand({ size = "md" }: { size?: "md" | "lg" }) {
  const mark = cateringMark(tenant.brand);
  if (mark.kind === "text")
    return <p className={`cb-brand cb-brand--${size} cb-brand--text`}>{tenant.name}</p>;
  return (
    <p className={`cb-brand cb-brand--${size}${mark.capsule ? " cb-brand--capsule" : ""}`}>
      <img className="cb-brand__logo" src={mark.src} alt={tenant.name} />
    </p>
  );
}

/**
 * Abone firmanın küçük "<Firma> için" rozeti (#23). `features.coBranding` kapalıysa hiç çizilmez.
 * Logo yoksa ya da yüklenemezse yalnızca ad. Koyu zeminde okunmayan logo açık kapsülde. `verified`:
 * girişte QR'ın bu firmaya ait olduğunu gösteren onay işareti.
 */
export function FirmBadge({
  firm,
  verified = false,
}: {
  firm: { name: string; logo_path: string | null };
  verified?: boolean;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<string | null>(null);
  const badge = firmBadge(firm, { enabled: tenant.features.coBranding, supabaseUrl: tenant.supabase.url });
  if (!badge) return null;
  const logo = badge.logo && failed !== badge.logo.src ? badge.logo : null;
  return (
    <p className={logo ? "cb-firm glass" : "cb-firm cb-firm--text glass"}>
      {logo ? (
        <span
          className={logo.capsule ? "cb-firm__logo cb-firm__logo--capsule" : "cb-firm__logo"}
          data-capsule={logo.capsule ? "" : undefined}
        >
          <img src={logo.src} alt="" onError={() => setFailed(logo.src)} />
        </span>
      ) : null}
      <span className="cb-firm__name">{t("menu.coBranding.for", { firm: badge.name })}</span>
      {verified ? (
        <svg
          className="cb-firm__check"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          role="img"
          aria-label={t("menu.firm.verified")}
        >
          <path d="M5 12.5 10 17l9-10" />
        </svg>
      ) : null}
    </p>
  );
}
