import { createFormatters } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import { lastSelection, type Employee } from "./logic.ts";

/** Sözlük, aktif dil ve biçimlendirme (Intl, tenant saat dilimi). */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const list = new Intl.ListFormat(lang, { type: "conjunction" });
    return {
      t,
      i18n,
      lang,
      fmt,
      /** "Ayşe Yılmaz"; anonimleştirilmiş satırda sözlükteki "Anonim çalışan". */
      nameOf: (e: Pick<Employee, "first_name" | "last_name" | "anonymized_at">) =>
        e.anonymized_at ? t("admin.employees.row.anonymous") : `${e.first_name} ${e.last_name}`.trim(),
      /** "Mehmet Kaya ve Selin Kaya" */
      join: (names: readonly string[]) => list.format(names),
      /** "Bugün 09:12 seçti" / "Dün seçti" / "3 Ara seçti" / "Henüz seçmedi" (tenant saat dilimi). */
      lastText: (iso: string | undefined, now: Date) => {
        const { kind } = lastSelection(iso, now, tenant.timezone);
        if (!iso || kind === "never") return t("admin.employees.last.never");
        const at = new Date(iso);
        if (kind === "today") return t("admin.employees.last.today", { time: fmt.time(at) });
        if (kind === "yesterday") return t("admin.employees.last.yesterday");
        return t("admin.employees.last.earlier", { date: fmt.date(at, { day: "numeric", month: "short" }) });
      },
    };
  }, [t, i18n, lang]);
}
