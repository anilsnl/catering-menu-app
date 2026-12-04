import { createFormatters, localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import { dayDate } from "./day.ts";
import type { IsoDate } from "./types.ts";

/**
 * Aktif dil ve biçimleyiciler. Saatler tenant saat diliminde. Basılı çıktıdaki yemek adları ve
 * etiket tarihi tenant'ın varsayılan dilinde (#41: paketleyen için tek dil).
 */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    const print = tenant.i18n.defaultLocale;
    const long = new Intl.DateTimeFormat(lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const numeric = new Intl.DateTimeFormat(lang, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    });
    const label = new Intl.DateTimeFormat(print, {
      day: "numeric",
      month: "short",
      weekday: "short",
      timeZone: "UTC",
    });
    const separator = new Intl.DateTimeFormat(print, {
      day: "numeric",
      month: "long",
      weekday: "long",
      timeZone: "UTC",
    });
    const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 0 });
    const number = new Intl.NumberFormat(lang);
    return {
      t,
      lang,
      printLocale: print,
      /** Ekranda: aktif dil, yoksa varsayılan. */
      text: (v: I18nText | null | undefined) => localized(v ?? {}, lang, tenant.i18n.defaultLocale),
      /** Basılı çıktıda: tenant'ın varsayılan dili. */
      printText: (v: I18nText | null | undefined) => localized(v ?? {}, print, print),
      /** "Çarşamba, 9 Aralık 2026" */
      longDate: (d: IsoDate) => long.format(dayDate(d)),
      /** "09.12.2026" */
      numericDate: (d: IsoDate) => numeric.format(dayDate(d)),
      /** Etikette: "9 Ara Çar" */
      labelDate: (d: IsoDate) => label.format(dayDate(d)),
      /** Ayırıcı etikette: "9 Aralık Çarşamba" */
      separatorDate: (d: IsoDate) => separator.format(dayDate(d)),
      /** Zaman damgası → "14:00" (tenant saat dilimi) */
      time: (iso: string) => fmt.time(new Date(iso)),
      /** Teslim saati kolonu ("15:00:00") zaten tenant saatinde */
      clock: (hhmmss: string | null) => (hhmmss ? hhmmss.slice(0, 5) : "—"),
      number: (n: number) => number.format(n),
      percent: (ratio: number) => percent.format(ratio),
    };
  }, [t, lang]);
}

export type Text = ReturnType<typeof useText>;
