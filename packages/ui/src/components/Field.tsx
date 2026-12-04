import { useId, type ReactNode } from "react";

export type FieldMessages = {
  /** Görünür etiket (sözlükten). */
  label: string;
  hint?: ReactNode;
  /** Doluysa alan hatalı sayılır; metin ekran okuyucuya da okunur. */
  error?: ReactNode;
};

/** Etiket, yardım ve hata metinlerinin kimliklerini üretir ve `aria-*` özniteliklerini hazırlar. */
export function useFieldIds(id: string | undefined, { hint, error }: Omit<FieldMessages, "label">) {
  const auto = useId();
  const inputId = id ?? auto;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return {
    inputId,
    hintId,
    errorId,
    aria: { "aria-describedby": describedBy, "aria-invalid": error ? (true as const) : undefined },
  };
}

export function FieldMessagesView({
  hint,
  error,
  hintId,
  errorId,
}: {
  hint?: ReactNode;
  error?: ReactNode;
  hintId?: string;
  errorId?: string;
}) {
  return (
    <>
      {hint ? (
        <p id={hintId} className="cma-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="cma-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
