// Ekranların ortak metin yardımcıları (#73). React kancası: `@cma/i18n/react › useLocaleText`.
// Daha önce menü uygulamasında ve her admin ekranında ayrı `useText` kopyası vardı.
import { createFormatters, localized, type I18nText } from "./index.ts";

export type TextOptions = {
  /** Çevrilebilir içeriğin düştüğü dil (`tenant.i18n.defaultLocale`) */
  defaultLocale: string;
  /** Tarih ve saatler bu saat diliminde (`tenant.timezone`) */
  timeZone: string;
};

/** `*_i18n` jsonb değeri; nesne değilse (null, dizi, metin) boş sayılır. */
const asI18n = (v: unknown): I18nText =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as I18nText) : null;

/** Dilin `uiLang` dilindeki adı, baş harfi büyük: ("en", "tr") → "İngilizce". Bilinmeyen kod olduğu gibi. */
function languageNameIn(code: string, uiLang: string): string {
  try {
    const name = new Intl.DisplayNames([uiLang], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(uiLang) + name.slice(1);
  } catch {
    return code;
  }
}

/** Aktif dil için çeviri, çevrilebilir içerik, `Intl` biçimleyicileri ve dil adları. */
export function createText<T>(t: T, lang: string, { defaultLocale, timeZone }: TextOptions) {
  return {
    t,
    lang,
    /** Tarih, saat, sayı (tenant saat dilimi) */
    fmt: createFormatters(lang, timeZone),
    /** Çevrilebilir içerik (`*_i18n`): aktif dil → varsayılan dil → ilk dolu değer */
    text: (value: unknown) => localized(asI18n(value), lang, defaultLocale),
    /** Dilin arayüz dilindeki adı (hata ve yardım metinleri): "Türkçe", "Turkish" */
    languageName: (code: string) => languageNameIn(code, lang),
    /** Dilin kendi dilindeki adı (dil sekmeleri): "Türkçe", "English" */
    nativeName: (code: string) => languageNameIn(code, code),
  };
}
