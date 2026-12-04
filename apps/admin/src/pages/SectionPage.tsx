import { useTranslation } from "@cma/i18n/react";
import { GlassCard } from "@cma/ui";
import { PageHeader } from "../layout/PageHeader.tsx";
import { useSelectedFirm } from "../layout/useSelectedFirm.ts";

/**
 * Bölüm iskeleti: ekranın kendisi ilgili issue'da gelir (#12–#19, #25, #26, #28).
 * Firma yetkilisinde seçili firmanın adı başlığın üstünde (#70; ekranlar firmayı `useSelectedFirm`'den okur).
 */
export function SectionPage({ navKey }: { navKey: string }) {
  const { t } = useTranslation();
  const { firm } = useSelectedFirm();
  return (
    <>
      <PageHeader title={t(`admin.nav.${navKey}`)} eyebrow={firm?.name} />
      <GlassCard padding="md" className="admin-notice">
        <p className="secondary">{t("common.comingSoon")}</p>
      </GlassCard>
    </>
  );
}
