import { useMemo } from "react";
import { useText as useBaseText } from "../../shared/useText.ts";
import type { IsoDate } from "./week.ts";

/** Takvim günü (YYYY-MM-DD) için Date; yalnızca UTC ile biçimlenir, saat dilimi kaymaz. */
const dayDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`);

/** Ortak metin kancası (`shared/useText.ts`) + haftalık menünün gün ve tarih aralığı biçimleri. */
export function useText() {
  const base = useBaseText();
  return useMemo(() => {
    const { lang, fmt } = base;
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
      ...base,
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
  }, [base]);
}

export type Text = ReturnType<typeof useText>;
