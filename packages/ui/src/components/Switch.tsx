import { useId, type ReactNode } from "react";
import { cx } from "../util.ts";

export type SwitchProps = {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/** Aç/kapa anahtarı: yerel checkbox + `role="switch"`. Space ile değişir; tüm satır tıklanabilir. */
export function Switch({ label, description, checked, onChange, disabled, className }: SwitchProps) {
  const descId = useId();
  return (
    <label className={cx("cma-switch", disabled && "cma-switch--disabled", className)}>
      <span className="cma-switch__text">
        <span className="cma-switch__label">{label}</span>
        {description ? (
          <span id={descId} className="cma-field__hint">
            {description}
          </span>
        ) : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={description ? descId : undefined}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span className="cma-switch__track" aria-hidden="true">
        <span className="cma-switch__thumb" />
      </span>
    </label>
  );
}
