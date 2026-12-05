import { createFormatters, localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import type { Json } from "@cma/supabase";
import { useMemo } from "react";
import tenant from "virtual:tenant";

const asText = (v: Json | undefined): I18nText =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as I18nText) : {};

/** Sözlük, aktif dil, çevrilebilir içerik (paket adı) ve sayı biçimi (Intl). */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    return {
      t,
      lang,
      text: (v: Json | undefined) => localized(asText(v), lang, tenant.i18n.defaultLocale),
      number: (n: number) => fmt.number(n),
    };
  }, [t, lang]);
}
