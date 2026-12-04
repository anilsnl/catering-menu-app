import { useTranslation } from "@cma/i18n/react";
import { Select } from "@cma/ui";
import type { SelectedFirm } from "./useSelectedFirm.ts";

/** Birden fazla firması olan firma yetkilisi için kabuktaki firma seçici (#70). */
export function FirmSwitcher({ selection }: { selection: SelectedFirm }) {
  const { t } = useTranslation();
  const { firm, firms, select } = selection;
  return (
    <Select
      className="admin-firm-switcher"
      label={t("admin.firmSwitcher.label")}
      options={firms.map((f) => ({ value: f.id, label: f.name }))}
      value={firm?.id ?? ""}
      onChange={(e) => select(e.target.value)}
    />
  );
}
