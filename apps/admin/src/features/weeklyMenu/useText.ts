import { createFormatters, localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import type { IsoDate } from "./week.ts";

/** Takvim günü (YYYY-MM-DD) için Date; yalnızca UTC ile biçimlenir, saat dilimi kaymaz. */
const dayDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`);

/** Aktif dil: çevrilebilir içerik, gün adları ve tarih aralıkları. Saatler tenant saat diliminde. */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const weekday = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" });
    const short = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
    const long = new Intl.DateTimeFormat(lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
    const range = new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "UTC" });
    return {
      t,
      lang,
      text: (v: I18nText) => localized(v ?? {}, lang, tenant.i18n.defaultLocale),
      /** "Pazartesi" */
      weekday: (d: IsoDate) => weekday.format(dayDate(d)),
      /** "7 Ara" */
      shortDate: (d: IsoDate) => short.format(dayDate(d)),
      /** "7 Aralık Pazartesi" */
      longDate: (d: IsoDate) => long.format(dayDate(d)),
      /** "7–11 Aralık" */
      range: (a: IsoDate, b: IsoDate) => range.formatRange(dayDate(a), dayDate(b)),
      time: (iso: string) => fmt.time(new Date(iso)),
      dateTime: (iso: string) => fmt.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" }),
    };
  }, [t, lang]);
}

export type Text = ReturnType<typeof useText>;
