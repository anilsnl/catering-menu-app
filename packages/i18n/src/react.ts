/** React bağlamı: uygulamalar react-i18next'i bu giriş üzerinden kullanır. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { createText, type TextOptions } from "./text.ts";

export { I18nextProvider, useTranslation } from "react-i18next";
export type { TextOptions } from "./text.ts";

/**
 * Aktif dil: `t`, `lang`, çevrilebilir içerik (`text`), biçimleyiciler (`fmt`) ve dil adları.
 * Uygulama tenant'ı verir: `useLocaleText({ defaultLocale: tenant.i18n.defaultLocale, timeZone: tenant.timezone })`.
 */
export function useLocaleText({ defaultLocale, timeZone }: TextOptions) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => createText(t, lang, { defaultLocale, timeZone }), [t, lang, defaultLocale, timeZone]);
}

export type LocaleText = ReturnType<typeof useLocaleText>;
