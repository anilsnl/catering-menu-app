import { SegmentedControl } from "./SegmentedControl.tsx";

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

/** Dil seçici: SegmentedControl üstünde, cam zeminli. */
export function LanguageSwitcher({ label, locales, value, onChange }: LanguageSwitcherProps) {
  if (locales.length < 2) return null;
  return (
    <SegmentedControl
      className="cma-segmented--glass"
      label={label}
      value={value}
      onChange={onChange}
      options={locales.map((l) => ({ value: l, label: nativeName(l), lang: l }))}
    />
  );
}
