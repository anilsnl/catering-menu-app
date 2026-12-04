import { useTranslation } from "@cma/i18n/react";
import { GlassCard } from "@cma/ui";
import { Link } from "react-router-dom";
import { PageHeader } from "../layout/PageHeader.tsx";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader eyebrow="404" title={t("admin.notFound.title")} />
      <GlassCard padding="md" className="admin-notice">
        <p className="secondary">{t("admin.notFound.body")}</p>
        <Link className="cma-btn cma-btn--secondary cma-btn--md" to="/">
          {t("common.backHome")}
        </Link>
      </GlassCard>
    </>
  );
}
