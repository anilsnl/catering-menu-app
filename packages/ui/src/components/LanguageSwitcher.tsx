import { useId } from "react";

export type LanguageSwitcherProps = {
  /** Erişilebilir grup adı, sözlükten (ör. `common.language`). */
  label: string;
  /** Tenant'ın dilleri. Birden azsa bileşen hiçbir şey çizmez. */
  locales: readonly string[];
  value: string;
  onChange: (locale: string) => void;
};

/** Her dilin kendi dilindeki adı: "Türkçe", "English". Sabit metin gerektirmez. */
function nativeName(locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return locale;
  }
}

/**
 * Segment görünümlü dil seçici. Yerel radio düğmeleri sayesinde klavye (ok tuşları)
 * ve ekran okuyucu desteği yerleşiktir. Segmentler en az 44 px (`--touch-target`).
 */
export function LanguageSwitcher({ label, locales, value, onChange }: LanguageSwitcherProps) {
  const name = useId();
  if (locales.length < 2) return null;
  return (
    <fieldset className="lang-switcher glass">
      <legend className="visually-hidden">{label}</legend>
      {locales.map((locale) => (
        <label key={locale} className="lang-switcher__option">
          <input
            type="radio"
            name={name}
            value={locale}
            checked={locale === value}
            onChange={() => onChange(locale)}
          />
          <span lang={locale}>{nativeName(locale)}</span>
        </label>
      ))}
    </fieldset>
  );
}
