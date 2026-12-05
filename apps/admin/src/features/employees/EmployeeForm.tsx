import { Button, TextField } from "@cma/ui";
import { useState, type FormEvent } from "react";
import {
  keyTwins,
  loginKey,
  validateEmployeeForm,
  type Employee,
  type EmployeeForm as FormValues,
  type EmployeeFormErrors,
  type EmployeeInput,
} from "./logic.ts";
import { useText } from "./useText.ts";

const EMPTY: FormValues = { firstName: "", lastName: "", last4: "" };

/**
 * Çalışan ekleme / düzenleme formu. Telefon için yalnızca son 4 hane istenir; tam numara alanı yoktur
 * (ADR 0002). Giriş anahtarı (`SOYAD · 4521`) canlı önizlenir; firmada aynı anahtar varsa uyarır.
 * Kontenjan doluysa (`blocked`) gönder düğmesi `aria-disabled` olur ve nedeni yazılıdır; sunucu yine reddeder.
 */
export function EmployeeForm({
  idPrefix,
  initial,
  employees,
  exceptId,
  submitLabel,
  blocked,
  onSubmit,
}: {
  idPrefix: string;
  initial?: FormValues;
  /** Firmanın çalışanları: aynı giriş anahtarı uyarısı için. */
  employees: readonly Employee[];
  /** Düzenlenen çalışan (kendisiyle karşılaştırılmaz). */
  exceptId?: string;
  submitLabel: string;
  /** Gönderim kapalıysa nedeni (ör. kontenjan dolu). */
  blocked?: string | null;
  /** Hata metni ya da başarıda `null`. Başarıda form (yeni kayıtta) boşalır. */
  onSubmit: (input: EmployeeInput) => Promise<string | null>;
}) {
  const { t, lang, nameOf, join } = useText();
  const [form, setForm] = useState<FormValues>(initial ?? EMPTY);
  const [errors, setErrors] = useState<EmployeeFormErrors | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const ids = {
    first: `${idPrefix}-first`,
    last: `${idPrefix}-last`,
    last4: `${idPrefix}-last4`,
    blocked: `${idPrefix}-blocked`,
  };
  const twins = keyTwins(employees, form, exceptId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || blocked) return;
    setError("");
    const v = validateEmployeeForm(form);
    if (!v.ok) {
      setErrors(v.errors);
      const first = v.errors.firstName ? ids.first : v.errors.lastName ? ids.last : ids.last4;
      document.getElementById(first)?.focus();
      return;
    }
    setErrors(null);
    setBusy(true);
    const failure = await onSubmit(v.value);
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    if (!initial) {
      setForm(EMPTY);
      document.getElementById(ids.first)?.focus();
    }
  }

  return (
    <form className="emp-form" noValidate onSubmit={(e) => void submit(e)}>
      <div className="emp-form__names">
        <TextField
          id={ids.first}
          label={t("admin.employees.form.firstName")}
          autoComplete="off"
          required
          maxLength={80}
          value={form.firstName}
          onChange={(e) => setForm({ ...form, firstName: e.target.value })}
          error={errors?.firstName ? t("admin.employees.form.errors.firstName") : undefined}
        />
        <TextField
          id={ids.last}
          label={t("admin.employees.form.lastName")}
          autoComplete="off"
          required
          maxLength={80}
          value={form.lastName}
          onChange={(e) => setForm({ ...form, lastName: e.target.value })}
          error={errors?.lastName ? t("admin.employees.form.errors.lastName") : undefined}
        />
      </div>
      <TextField
        id={ids.last4}
        label={t("admin.employees.form.last4")}
        hint={t("admin.employees.form.last4Hint")}
        inputMode="numeric"
        autoComplete="off"
        pattern="[0-9]{4}"
        required
        maxLength={4}
        value={form.last4}
        onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, "").slice(0, 4) })}
        error={errors?.last4 ? t("admin.employees.form.errors.last4") : undefined}
      />
      <p className="emp-key-preview">
        <span className="emp-key-preview__label">{t("admin.employees.form.keyLabel")}</span>
        <span className="emp-key-preview__value">{loginKey(form.lastName, form.last4, lang)}</span>
      </p>
      <div aria-live="polite" className="emp-form__live">
        {twins.length ? (
          <p className="emp-warning-text">
            {t("admin.employees.form.twin", { names: join(twins.map((x) => nameOf(x))) })}
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="emp-error">
          {error}
        </p>
      ) : null}
      {blocked ? (
        <p id={ids.blocked} className="emp-blocked">
          {blocked}
        </p>
      ) : null}
      {/* Gönderim sürerken ya da kontenjan doluyken devre dışı bırakılmaz: odaklanabilir kalsın, neden okunsun */}
      <Button
        type="submit"
        variant="primary"
        block
        aria-disabled={busy || !!blocked || undefined}
        aria-describedby={blocked ? ids.blocked : undefined}
      >
        {busy ? t("admin.employees.form.saving") : submitLabel}
      </Button>
    </form>
  );
}
