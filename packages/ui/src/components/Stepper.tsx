import { useId } from "react";
import { cx, stepValue } from "../util.ts";
import { IconButton } from "./Button.tsx";
import { MinusIcon, PlusIcon } from "./icons.tsx";

export type StepperProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Düğmelerin erişilebilir adları (sözlükten). */
  decrementLabel: string;
  incrementLabel: string;
  /** Gösterim (ör. `Intl.NumberFormat`); varsayılan sayının kendisi. */
  format?: (value: number) => string;
  className?: string;
};

/** Sayı artır/azalt. Değer değişince `aria-live` ile duyurulur; sınırda ilgili düğme devre dışı. */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  decrementLabel,
  incrementLabel,
  format = String,
  className,
}: StepperProps) {
  const labelId = useId();
  const bounds = { min, max, step };
  return (
    <div role="group" aria-labelledby={labelId} className={cx("cma-stepper", className)}>
      <span id={labelId} className="cma-field__label">
        {label}
      </span>
      <div className="cma-stepper__controls">
        <IconButton
          label={decrementLabel}
          icon={<MinusIcon />}
          disabled={min !== undefined && value <= min}
          onClick={() => onChange(stepValue(value, -1, bounds))}
        />
        <output aria-live="polite" className="cma-stepper__value">
          {format(value)}
        </output>
        <IconButton
          label={incrementLabel}
          icon={<PlusIcon />}
          disabled={max !== undefined && value >= max}
          onClick={() => onChange(stepValue(value, 1, bounds))}
        />
      </div>
    </div>
  );
}
