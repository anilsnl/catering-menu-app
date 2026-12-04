import { useTranslation } from "@cma/i18n/react";
import { GlassCard } from "@cma/ui";
import { PageHeader } from "../layout/PageHeader.tsx";

/** Bölüm iskeleti: ekranın kendisi ilgili issue'da gelir (#12–#19, #25, #26, #28). */
export function SectionPage({ navKey }: { navKey: string }) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t(`admin.nav.${navKey}`)} />
      <GlassCard padding="md" className="admin-notice">
        <p className="secondary">{t("common.comingSoon")}</p>
      </GlassCard>
    </>
  );
}
