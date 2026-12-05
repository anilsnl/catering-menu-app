import { useLocaleText } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";

const OPTIONS = { defaultLocale: tenant.i18n.defaultLocale, timeZone: tenant.timezone };

/** Ortak metin kancası (`@cma/i18n/react › useLocaleText`) + menünün gün etiketleri. */
export function useText() {
  const base = useLocaleText(OPTIONS);
  return useMemo(() => {
    const weekdayShort = new Intl.DateTimeFormat(base.lang, { weekday: "short", timeZone: tenant.timezone });
    const weekdayLong = new Intl.DateTimeFormat(base.lang, { weekday: "long", timeZone: tenant.timezone });
    return {
      ...base,
      weekdayShort: (d: Date) => weekdayShort.format(d),
      weekdayLong: (d: Date) => weekdayLong.format(d),
    };
  }, [base]);
}
