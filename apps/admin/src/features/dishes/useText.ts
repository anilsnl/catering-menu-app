import { localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";

/** Dilin kendi dilindeki adı ("Türkçe", "English"): dil sekmeleri için. */
export function nativeName(locale: string): string {
  return displayName(locale, locale);
}

/** Dilin arayüz dilindeki adı (hata ve yardım metinlerinde). */
export function displayName(locale: string, uiLang: string): string {
  try {
    const name = new Intl.DisplayNames([uiLang], { type: "language" }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(uiLang) + name.slice(1);
  } catch {
    return locale;
  }
}

/** Aktif dil, çeviri ve çevrilebilir içeriğin (`*_i18n`) yerelleştirilmesi. */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(
    () => ({
      t,
      lang,
      text: (v: I18nText) => localized(v, lang, tenant.i18n.defaultLocale),
    }),
    [t, lang],
  );
}
