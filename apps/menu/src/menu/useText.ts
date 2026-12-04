import { createFormatters, localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";

/** Aktif dil: çevrilebilir içerik (`*_i18n`), tarih/saat biçimleyicileri ve gün etiketleri. */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const weekdayShort = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: tenant.timezone });
    const weekdayLong = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: tenant.timezone });
    return {
      t,
      lang,
      fmt,
      text: (v: I18nText | null | undefined) => localized(v ?? {}, lang, tenant.i18n.defaultLocale),
      weekdayShort: (d: Date) => weekdayShort.format(d),
      weekdayLong: (d: Date) => weekdayLong.format(d),
    };
  }, [t, lang]);
}
