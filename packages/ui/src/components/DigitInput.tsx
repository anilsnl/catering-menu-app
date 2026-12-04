import { cleanDigits, cx } from "../util.ts";
import { FieldMessagesView, useFieldIds, type FieldMessages } from "./Field.tsx";

export type DigitInputProps = FieldMessages & {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  id?: string;
  disabled?: boolean;
  /** Tüm haneler girilince (ör. otomatik gönderim). */
  onComplete?: (value: string) => void;
  className?: string;
};

/**
 * Hane kutuları (telefonun son 4 hanesi). Tek bir gerçek input kutuların üstünde durur:
 * yapıştırma, geri silme, otomatik doldurma ve ekran okuyucu tek alan gibi çalışır.
 */
export function DigitInput({
  label,
  hint,
  error,
  value,
  onChange,
  length = 4,
  id,
  disabled,
  onComplete,
  className,
}: DigitInputProps) {
  const f = useFieldIds(id, { hint, error });
  const digits = cleanDigits(value, length);
  return (
    <div className={cx("cma-field", className)}>
      <label htmlFor={f.inputId} className="cma-field__label">
        {label}
      </label>
      <div className="cma-digits" data-error={error ? "" : undefined}>
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={cx("cma-digits__box", i === digits.length && "cma-digits__box--active")}
          >
            {digits[i] ?? ""}
          </span>
        ))}
        <input
          id={f.inputId}
          className="cma-digits__input"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={length}
          value={digits}
          disabled={disabled}
          {...f.aria}
          onChange={(e) => {
            const next = cleanDigits(e.currentTarget.value, length);
            onChange(next);
            if (next.length === length) onComplete?.(next);
          }}
        />
      </div>
      <FieldMessagesView hint={hint} error={error} hintId={f.hintId} errorId={f.errorId} />
    </div>
  );
}
