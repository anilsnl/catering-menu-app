import { useTranslation } from "@cma/i18n/react";
import { imageUrl } from "@cma/supabase/images";
import { Avatar } from "@cma/ui";
import tenant from "virtual:tenant";

/** QR ile doğrulanmış firmanın rozeti: logo (yoksa baş harfler), ad ve onay işareti. */
export function FirmBadge({ firm }: { firm: { name: string; logo_path: string | null } }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="menu-firm glass">
      {firm.logo_path ? (
        <img
          className="menu-firm__logo"
          src={imageUrl(tenant.supabase.url, "firm-logos", firm.logo_path, 400)}
          alt=""
          width={28}
          height={28}
        />
      ) : (
        <Avatar name={firm.name} locale={i18n.resolvedLanguage} size="sm" />
      )}
      <span className="menu-firm__name">{firm.name}</span>
      <svg
        className="menu-firm__check"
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
    </div>
  );
}
