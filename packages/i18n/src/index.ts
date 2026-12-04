import { createInstance, type i18n as I18n } from "i18next";
import en from "./locales/en.json" with { type: "json" };
import tr from "./locales/tr.json" with { type: "json" };
import { buildResources, type Dict } from "./resources.ts";

/**
 * Arayüz metinleri ve biçimlendirme. Anahtarlar `ad-alanı.anahtar` biçiminde
 * (`common`, `format`, `admin`, `menu`, `landing`); `tr.json` kaynak, `en.json` çeviri.
 * Ekrana özel metinler `locales/features/<uygulama>-<özellik>.<dil>.json` dosyalarında; her uygulama yalnızca
 * kendi sözlüklerini (`@cma/i18n/features/admin` | `menu`) `createI18n`'e verir, ana sözlüğe birleştirilir.
 * Hangi dillerin yükleneceğini tenant belirler (`tenant.json › i18n`).
 */
export const supportedLocales = ["tr", "en"] as const;
export type Locale = (typeof supportedLocales)[number];
export const defaultLocale: Locale = "tr";

/** Ana sözlükler. Özellik sözlükleri burada değil, uygulamanın `createI18n` çağrısında eklenir (#75). */
export const resources: Record<Locale, Dict> = { tr, en };

/** Kullanıcı dil tercihinin saklandığı `localStorage` anahtarı. Her uygulama kendi alan adında olduğundan tenant'a göre ayrışır. */
export const LOCALE_STORAGE_KEY = "cma.locale";

function lookup(dict: Dict | undefined, key: string): string | undefined {
  let node: string | Dict | undefined = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

/**
 * React dışı (Astro, build zamanı) çeviri. Aktif dilde yoksa varsayılan dile, o da yoksa anahtarın kendisine düşer.
 * React uygulamalarında `createI18n` + `useTranslation` kullanılır.
 */
export function t(key: string, locale: Locale = defaultLocale, fallback: Locale = defaultLocale): string {
  return lookup(resources[locale], key) ?? lookup(resources[fallback], key) ?? key;
}

/** Bir sözlükteki tüm yaprak anahtarları `a.b.c` biçiminde döner. */
export function flattenKeys(dict: Dict, prefix = ""): string[] {
  return Object.entries(dict).flatMap(([k, v]) =>
    typeof v === "string" ? [prefix + k] : flattenKeys(v, prefix + k + "."),
  );
}

export type TenantLocales = { locales: readonly Locale[]; defaultLocale: Locale };

/** Dil sırası: kayıtlı tercih → tarayıcı dili (tenant destekliyorsa, `en-US` → `en`) → tenant varsayılanı. */
export function detectLocale({
  locales,
  defaultLocale,
  stored,
  browser,
}: TenantLocales & { stored: string | null | undefined; browser: readonly string[] }): Locale {
  const pick = (tag: string | null | undefined) => {
    const base = tag?.toLowerCase().split("-")[0];
    return locales.find((l) => l === base);
  };
  if (pick(stored)) return pick(stored)!;
  for (const tag of browser) {
    const hit = pick(tag);
    if (hit) return hit;
  }
  return defaultLocale;
}

export type LocaleStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): LocaleStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // Gizli mod ya da kapalı depolama
  }
}

export type CreateI18nOptions = TenantLocales & {
  /** Varsayılan: `localStorage` */
  storage?: LocaleStorage;
  /** Varsayılan: `navigator.languages` */
  browser?: readonly string[];
  /**
   * Uygulamanın özellik sözlükleri: `import features from "@cma/i18n/features/admin"`.
   * Yalnızca verilen dosyalar pakete girer; anahtar ana sözlüğü ezemez.
   */
  features?: Record<string, Dict>;
};

/**
 * Tenant'ın dilleriyle senkron başlatılmış bir i18next örneği. Yalnızca `locales` içindeki sözlükler yüklenir.
 * Dil değişince tercih saklanır ve `<html lang>` güncellenir; sayfa yenilenmez.
 */
export function createI18n(options: CreateI18nOptions): I18n {
  const { locales, defaultLocale: fallback } = options;
  const storage = options.storage ?? browserStorage();
  const browser = options.browser ?? (typeof navigator === "undefined" ? [] : navigator.languages);
  let stored: string | null;
  try {
    stored = storage?.getItem(LOCALE_STORAGE_KEY) ?? null;
  } catch {
    stored = null;
  }
  const lng = detectLocale({ locales, defaultLocale: fallback, stored, browser });

  const dicts = options.features ? buildResources<Locale>(resources, options.features) : resources;
  const instance = createInstance();
  void instance.init({
    resources: Object.fromEntries(locales.map((l) => [l, { translation: dicts[l] }])),
    lng,
    fallbackLng: fallback,
    supportedLngs: [...locales],
    initAsync: false,
    interpolation: { escapeValue: false }, // React zaten kaçışlar
  });

  const apply = (l: string) => {
    if (typeof document !== "undefined") document.documentElement.lang = l;
  };
  apply(lng);
  instance.on("languageChanged", (l) => {
    apply(l);
    try {
      storage?.setItem(LOCALE_STORAGE_KEY, l);
    } catch {
      // Depolama kapalıysa tercih yalnızca bu oturumda geçerli
    }
  });
  return instance;
}

/** Çevrilebilir içerik (`name_i18n` gibi `jsonb` alanlar). */
export type I18nText = Partial<Record<string, string>> | null | undefined;

/** İstenen dil yoksa (ya da boşsa) varsayılan dile, o da yoksa ilk dolu değere düşer. */
export function localized(value: I18nText, lang: string, defaultLang: string): string {
  if (!value) return "";
  const ok = (v: string | undefined): v is string => typeof v === "string" && v.trim() !== "";
  const own = value[lang];
  if (ok(own)) return own;
  const def = value[defaultLang];
  if (ok(def)) return def;
  return Object.values(value).find(ok) ?? "";
}

/** `Intl` biçimleyicileri; tarih ve saat tenant'ın saat dilimine göre. */
export function createFormatters(locale: string, timeZone: string) {
  const dayParts = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  });
  const timeFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const dict = (resources as Record<string, Dict>)[locale];
  const pattern = lookup(dict, "format.dayLabel") ?? t("format.dayLabel");

  return {
    /** Menü günleri için: `9 Aralık Çarşamba` / `Wednesday, 9 December` (desen sözlükte: `format.dayLabel`). */
    dayLabel(date: Date): string {
      const parts = Object.fromEntries(dayParts.formatToParts(date).map((p) => [p.type, p.value]));
      return pattern.replace(/\{\{(\w+)\}\}/g, (_, name: string) => parts[name] ?? "");
    },
    date(date: Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
    },
    time(date: Date): string {
      return timeFmt.format(date);
    },
    number(value: number, options?: Intl.NumberFormatOptions): string {
      return new Intl.NumberFormat(locale, options).format(value);
    },
  };
}
export type Formatters = ReturnType<typeof createFormatters>;
