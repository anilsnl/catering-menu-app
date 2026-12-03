import en from "./locales/en.json";
import tr from "./locales/tr.json";

/**
 * Geçici, bağımlılıksız çeviri yardımcısı. #3 ile i18next'e geçilecek;
 * anahtar yapısı (`ad-alanı.anahtar`) aynı kalır.
 */
export const supportedLocales = ["tr", "en"] as const;
export type Locale = (typeof supportedLocales)[number];
export const defaultLocale: Locale = "tr";

type Dict = { [key: string]: string | Dict };
export const resources: Record<Locale, Dict> = { tr, en };

function lookup(dict: Dict, key: string): string | undefined {
  let node: string | Dict | undefined = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Anahtarı çevirir; aktif dilde yoksa varsayılan dile, o da yoksa anahtarın kendisine düşer. */
export function t(key: string, locale: Locale = defaultLocale): string {
  return lookup(resources[locale], key) ?? lookup(resources[defaultLocale], key) ?? key;
}

/** Bir sözlükteki tüm yaprak anahtarları `a.b.c` biçiminde döner. */
export function flattenKeys(dict: Dict, prefix = ""): string[] {
  return Object.entries(dict).flatMap(([k, v]) =>
    typeof v === "string" ? [prefix + k] : flattenKeys(v, prefix + k + "."),
  );
}
