import type { InputHTMLAttributes } from "react";
import { cx } from "../util.ts";
import { FieldMessagesView, useFieldIds, type FieldMessages } from "./Field.tsx";

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> &
  FieldMessages & { size?: "md" | "lg" };

/** Etiketli metin alanı. Hata `aria-invalid` + `aria-describedby` ile bağlanır. */
export function TextField({
  label,
  hint,
  error,
  id,
  size = "md",
  className,
  type = "text",
  ...rest
}: TextFieldProps) {
  const f = useFieldIds(id, { hint, error });
  return (
    <div className={cx("cma-field", className)}>
      <label htmlFor={f.inputId} className="cma-field__label">
        {label}
      </label>
      <input
        id={f.inputId}
        type={type}
        className={cx("cma-input", `cma-input--${size}`)}
        {...f.aria}
        {...rest}
      />
      <FieldMessagesView hint={hint} error={error} hintId={f.hintId} errorId={f.errorId} />
    </div>
  );
}
