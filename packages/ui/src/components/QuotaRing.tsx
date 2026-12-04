import { cx } from "../util.ts";

export type QuotaRingProps = {
  /** Erişilebilir ad (sözlükten), ör. "Kontenjan". */
  label: string;
  value: number;
  max: number;
  /** Ekran okuyucu metni (ör. "20 kişilik kontenjanın 12'si dolu"). */
  valueText?: string;
  /** Halkanın ortasındaki gösterim; varsayılan `değer/en çok`. */
  format?: (value: number, max: number) => string;
  size?: number;
  className?: string;
};

/** Kontenjan halkası. `role="meter"`; dolunca tehlike tonuna geçer. */
export function QuotaRing({
  label,
  value,
  max,
  valueText,
  format = (v, m) => `${v}/${m}`,
  size = 96,
  className,
}: QuotaRingProps) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className={cx("cma-ring", ratio >= 1 && "cma-ring--full", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="cma-ring__track" cx="50" cy="50" r={r} />
        <circle
          className="cma-ring__value"
          cx="50"
          cy="50"
          r={r}
          strokeDasharray={`${c * ratio} ${c}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <span className="cma-ring__text" style={{ fontSize: Math.round(size * 0.19) }} aria-hidden="true">
        {format(value, max)}
      </span>
    </span>
  );
}
