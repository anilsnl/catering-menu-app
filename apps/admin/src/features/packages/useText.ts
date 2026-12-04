import { localized, type I18nText } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import type { Json } from "@cma/supabase";
import { useMemo } from "react";
import tenant from "virtual:tenant";

const asText = (v: Json | undefined): I18nText =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as I18nText) : {};

/** Aktif dil: sözlük, çevrilebilir içerik (`*_i18n`, varsayılan dile düşer) ve dil adları. */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    let names: Intl.DisplayNames | undefined;
    try {
      names = new Intl.DisplayNames([lang], { type: "language" });
    } catch {
      names = undefined;
    }
    const capital = (s: string, l: string) => s.charAt(0).toLocaleUpperCase(l) + s.slice(1);
    return {
      t,
      lang,
      text: (v: Json | undefined) => localized(asText(v), lang, tenant.i18n.defaultLocale),
      /** Dilin arayüz dilindeki adı ("Türkçe", "Turkish"). */
      languageName: (code: string) => capital(names?.of(code) ?? code, lang),
      /** Dilin kendi dilindeki adı (sekmeler): "Türkçe", "English". */
      nativeName: (code: string) => {
        try {
          return capital(new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code, code);
        } catch {
          return code;
        }
      },
    };
  }, [t, lang]);
}
