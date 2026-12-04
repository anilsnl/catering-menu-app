import { createFormatters } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import type { IsoDate, Month } from "./report.ts";

/** Takvim günü için Date; yalnızca UTC ile biçimlenir, saat dilimi kaymaz. */
const dayDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`);

/** Sözlük, aktif dil, sayı ve tarih biçimleri (anlar tenant saat diliminde). */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const month = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" });
    const dayMonth = new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "UTC" });
    const weekday = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" });
    return {
      t,
      lang,
      /** "Aralık 2026" */
      month: (m: Month) => month.format(dayDate(`${m}-01`)),
      /** "3 Aralık" */
      dayMonth: (d: IsoDate) => dayMonth.format(dayDate(d)),
      /** "Perşembe" */
      weekday: (d: IsoDate) => weekday.format(dayDate(d)),
      /** Ayın günü: "3" */
      dayNumber: (d: IsoDate) => String(Number(d.slice(8))),
      /** Kapanış saati, tenant saat diliminde: "10:30" */
      time: (iso: string) => fmt.time(new Date(iso)),
      number: (n: number) => fmt.number(n),
    };
  }, [t, lang]);
}

export type Text = ReturnType<typeof useText>;
