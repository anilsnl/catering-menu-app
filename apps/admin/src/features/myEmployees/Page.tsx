import { useTranslation } from "@cma/i18n/react";
import { useSelectedFirm } from "../../layout/useSelectedFirm.ts";
import { EmployeesScreen } from "../employees/EmployeesScreen.tsx";

/**
 * Çalışanlarım (#25), firma yetkilisi: seçili firmanın (`useSelectedFirm`, birden fazla firmada kabuktaki
 * seçici ve `?firma=`) çalışanları, kontenjan dahilinde. Ekran Çalışanlar ile ortak; RLS yalnızca kendi
 * firmasını okutur ve yazdırır, silme yoktur, anonimleştirme catering yöneticisindedir.
 */
export default function MyEmployeesPage() {
  const { t } = useTranslation();
  const { firm } = useSelectedFirm();
  return (
    <EmployeesScreen
      mode="firm"
      header="screen"
      title={t("admin.nav.myEmployees")}
      eyebrow={firm?.name}
      firm={firm}
    />
  );
}
