import { useTranslation } from "@cma/i18n/react";
import { GlassCard } from "@cma/ui";
import { MenuLayout } from "../components/MenuLayout.tsx";
import { FirmCodeForm } from "./FirmCodeForm.tsx";

/** Firma adresi olmadan açılış: QR'ı okutma yönlendirmesi; okutamayan için firma kodu (#77). */
export function ScanPage() {
  const { t } = useTranslation();
  return (
    <MenuLayout title={t("menu.scan.title")}>
      <GlassCard className="menu-card" padding="lg">
        <h1 className="menu-title">{t("menu.scan.title")}</h1>
        <p className="secondary">{t("menu.scan.body")}</p>
        <FirmCodeForm />
      </GlassCard>
    </MenuLayout>
  );
}
