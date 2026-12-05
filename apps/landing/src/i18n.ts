// Landing metinleri (#29): ana sözlük + `landing-*` özellik sözlükleri, build zamanında. Metinler
// statik HTML'e yazılır; istemciye sözlük ya da i18next gitmez.
import { createI18n } from "@cma/i18n";
import features from "@cma/i18n/features/landing";
import tenant from "virtual:tenant";

// Build'de tarayıcı yok: dil tercihi okunmaz/saklanmaz, her sayfa kendi diliyle çizilir
const noStorage = { getItem: () => null, setItem: () => undefined };
const i18n = createI18n({ ...tenant.i18n, features, storage: noStorage, browser: [] });

/** Sabit dilli çeviri işlevi (sayfa dili). */
export const textFor = (lang: string) => i18n.getFixedT(lang);
export type T = ReturnType<typeof textFor>;

/** Dilin kendi dilindeki adı: "Türkçe", "English". */
export function nativeName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}
