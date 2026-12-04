import { useId, type ReactNode } from "react";
import { cx } from "../util.ts";

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  /** Erişilebilir ad farklı olacaksa (ör. "Pzt 7" yerine "Pazartesi 7 Aralık"). */
  ariaLabel?: string;
  disabled?: boolean;
  lang?: string;
};

export type SegmentedControlProps<T extends string> = {
  /** Grup adı (sözlükten). Varsayılan olarak yalnızca ekran okuyucuya söylenir. */
  label: string;
  showLabel?: boolean;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** `fill`: segmentler satırı eşit paylaşır (mobil gün seçici). */
  layout?: "inline" | "fill";
  className?: string;
};

/**
 * Segment kontrolü. Yerel radio grubu: ok tuşları, devre dışı seçeneği atlama ve ekran okuyucu
 * duyurusu tarayıcıdan gelir. Segmentler en az 44 px.
 */
export function SegmentedControl<T extends string>({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  layout = "inline",
  className,
}: SegmentedControlProps<T>) {
  const name = useId();
  return (
    <fieldset className={cx("cma-segmented", `cma-segmented--${layout}`, className)}>
      <legend className={showLabel ? "cma-field__label" : "visually-hidden"}>{label}</legend>
      <div className="cma-segmented__track">
        {options.map((o) => (
          <label key={o.value} className="cma-segmented__option">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              disabled={o.disabled}
              aria-label={o.ariaLabel}
              onChange={() => onChange(o.value)}
            />
            {/* Ayrı erişilebilir ad varsa görünen kısa etiket ekran okuyucuda tekrar okunmaz */}
            <span lang={o.lang} aria-hidden={o.ariaLabel ? true : undefined}>
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
