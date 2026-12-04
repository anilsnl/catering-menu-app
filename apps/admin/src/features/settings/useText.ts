import { createFormatters } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import type { AuditFormat } from "./audit.ts";
import type { IsoDate, Month } from "./calendar.ts";

/** Takvim günü için Date; yalnızca UTC ile biçimlenir, saat dilimi kaymaz. */
const dayDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`);
/** 2026-12-07 bir Pazartesi: ISO gün numarasından tarih. */
const dowDate = (dow: number) => new Date(Date.UTC(2026, 11, 6 + dow));

/** Sözlük, aktif dil ve tarih biçimleri (takvim günleri UTC, anlar tenant saat diliminde). */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const month = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" });
    const long = new Intl.DateTimeFormat(lang, {
      day: "numeric",
      month: "long",
      weekday: "long",
      timeZone: "UTC",
    });
    const longYear = new Intl.DateTimeFormat(lang, {
      day: "numeric",
      month: "long",
      year: "numeric",
      weekday: "long",
      timeZone: "UTC",
    });
    const short = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" });
    const full = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" });
    const weekdayShort = (dow: number) => short.format(dowDate(dow));
    const audit: AuditFormat = {
      t: (key, params) => t(key, params ?? {}),
      date: (iso) => longYear.format(dayDate(iso)),
      weekdays: (days) => days.map(weekdayShort).join(", "),
    };
    return {
      t,
      lang,
      /** "Aralık 2026" */
      month: (m: Month) => month.format(dayDate(`${m}-01`)),
      /** "19 Aralık Cumartesi" */
      longDate: (d: IsoDate) => long.format(dayDate(d)),
      /** "Pzt" */
      weekdayShort,
      /** "Pazartesi" */
      weekdayLong: (dow: number) => full.format(dowDate(dow)),
      /** "4 Ara 2026 10:30" (tenant saat dilimi) */
      dateTime: (iso: string) => fmt.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" }),
      audit,
    };
  }, [t, lang]);
}

export type Text = ReturnType<typeof useText>;
