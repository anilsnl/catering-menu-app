// Landing texts (#29): the main dictionary + `landing-*` feature dictionaries, at build time. Texts are
// written into static HTML; neither dictionaries nor i18next are shipped to the client.
import { createI18n } from "@cma/i18n";
import features from "@cma/i18n/features/landing";
import tenant from "virtual:tenant";

// No browser at build time: no locale preference is read or stored; each page renders in its own locale
const noStorage = { getItem: () => null, setItem: () => undefined };
const i18n = createI18n({ ...tenant.i18n, features, storage: noStorage, browser: [] });

/** Translation function fixed to one locale (the page locale). */
export const textFor = (lang: string) => i18n.getFixedT(lang);
export type T = ReturnType<typeof textFor>;

/** The locale's name in itself: "Türkçe", "English". */
export function nativeName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}
