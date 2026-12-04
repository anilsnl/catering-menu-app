import { useTranslation } from "@cma/i18n/react";
import { GlassCard } from "@cma/ui";
import { Link } from "react-router-dom";
import { PageHeader } from "../layout/PageHeader.tsx";

export function ForbiddenPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader eyebrow="403" title={t("admin.forbidden.title")} />
      <GlassCard padding="md" className="admin-notice">
        <p className="secondary">{t("admin.forbidden.body")}</p>
        <Link className="cma-btn cma-btn--secondary cma-btn--md" to="/">
          {t("common.backHome")}
        </Link>
      </GlassCard>
    </>
  );
}
