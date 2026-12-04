import type { SelectHTMLAttributes } from "react";
import { cx } from "../util.ts";
import { FieldMessagesView, useFieldIds, type FieldMessages } from "./Field.tsx";
import { ChevronDownIcon } from "./icons.tsx";

export type SelectOption = { value: string; label: string; disabled?: boolean };

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> &
  FieldMessages & {
    options: readonly SelectOption[];
    /** Boş seçenek metni (sözlükten); verilirse ilk seçenek olarak eklenir. */
    placeholder?: string;
  };

/** Yerel `<select>`: mobilde sistem seçicisi açılır. */
export function Select({ label, hint, error, id, options, placeholder, className, ...rest }: SelectProps) {
  const f = useFieldIds(id, { hint, error });
  return (
    <div className={cx("cma-field", className)}>
      <label htmlFor={f.inputId} className="cma-field__label">
        {label}
      </label>
      <div className="cma-select">
        <select id={f.inputId} className="cma-input cma-select__control" {...f.aria} {...rest}>
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="cma-select__chevron" aria-hidden="true">
          <ChevronDownIcon />
        </span>
      </div>
      <FieldMessagesView hint={hint} error={error} hintId={f.hintId} errorId={f.errorId} />
    </div>
  );
}
