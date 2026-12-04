import { cx } from "../util.ts";

export type ProgressBarProps = {
  label: string;
  value: number;
  max: number;
  valueText?: string;
  tone?: "accent" | "success" | "danger";
  className?: string;
};

/** İlerleme çubuğu (`role="progressbar"`). */
export function ProgressBar({ label, value, max, valueText, tone = "accent", className }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className={cx("cma-progress", `cma-progress--${tone}`, className)}
    >
      <span className="cma-progress__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}
