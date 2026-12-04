import { Button, Select, TextField } from "@cma/ui";
import { useEffect, useState, type FormEvent } from "react";
import type { Role } from "../../navigation.ts";
import { grantAdmin, inviteUser } from "./api.ts";
import { runAddFlow, validateAddForm, type AddErrors, type Firm } from "./logic.ts";
import { useText } from "./useText.ts";

const EMAIL_ID = "adm-add-email";

/**
 * Yönetici / yetkili ekleme formu (#70). Önce `grant_admin`: hesabı olan kişi davetsiz eklenir.
 * Hesap yoksa `invite-user`; davet 409 `user_exists` dönerse `grant_admin` bir kez daha.
 */
export function AddForm({
  role,
  firms,
  defaultFirmId,
  onDone,
}: {
  role: Role;
  firms: readonly Firm[];
  defaultFirmId: string | null;
  /** Başarılı sonuç: duyurulacak metin. */
  onDone: (message: string) => void;
}) {
  const { t, lang } = useText();
  const [form, setForm] = useState({ email: "", fullName: "", firmId: defaultFirmId ?? "" });
  const [errors, setErrors] = useState<AddErrors | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Panel açıldıktan sonra (showModal odağı yerleştirdikten sonra) ilk alana geç
  useEffect(() => {
    const id = requestAnimationFrame(() => document.getElementById(EMAIL_ID)?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const v = validateAddForm(form, role);
    if (!v.ok) {
      setErrors(v.errors);
      const first = v.errors.email ? EMAIL_ID : v.errors.fullName ? "adm-add-name" : "adm-add-firm";
      document.getElementById(first)?.focus();
      return;
    }
    setErrors(null);
    setBusy(true);
    const { email, fullName, firmId } = v.value;
    const outcome = await runAddFlow({
      grant: () => grantAdmin({ email, role, firmId, fullName }),
      invite: () => inviteUser({ email, fullName, role, firmId, locale: lang }),
    });
    setBusy(false);
    if (!outcome.ok) {
      setError(t(outcome.key));
      return;
    }
    const firm = firms.find((f) => f.id === firmId)?.name ?? "";
    onDone(t(`admin.admins.result.${outcome.status}`, { name: fullName, email, firm }));
  }

  const firmField = role === "firm_admin";
  return (
    <form className="adm-form" noValidate onSubmit={(e) => void submit(e)}>
      <p className="secondary adm-form__intro">{t("admin.admins.form.intro")}</p>
      <TextField
        id={EMAIL_ID}
        label={t("admin.admins.form.email")}
        type="email"
        autoComplete="off"
        inputMode="email"
        spellCheck={false}
        required
        maxLength={254}
        value={form.email}
        onChange={(e) => setForm({ ...form, email: e.target.value })}
        error={errors?.email ? t("admin.admins.form.errors.email") : undefined}
      />
      <TextField
        id="adm-add-name"
        label={t("admin.admins.form.fullName")}
        hint={t("admin.admins.form.fullNameHint")}
        autoComplete="off"
        required
        maxLength={120}
        value={form.fullName}
        onChange={(e) => setForm({ ...form, fullName: e.target.value })}
        error={errors?.fullName ? t("admin.admins.form.errors.fullName") : undefined}
      />
      {firmField ? (
        <Select
          id="adm-add-firm"
          label={t("admin.admins.form.firm")}
          placeholder={t("admin.admins.form.firmPlaceholder")}
          required
          options={firms.map((f) => ({ value: f.id, label: f.name }))}
          value={form.firmId}
          onChange={(e) => setForm({ ...form, firmId: e.target.value })}
          error={errors?.firm ? t("admin.admins.form.errors.firm") : undefined}
        />
      ) : null}
      {error ? (
        <p role="alert" className="adm-error">
          {error}
        </p>
      ) : null}
      {/* Gönderim sürerken devre dışı bırakılmaz: odak düğmede kalsın (devre dışı öğe odağı kaybeder) */}
      <Button type="submit" variant="primary" block aria-disabled={busy || undefined}>
        {busy ? t("admin.admins.form.sending") : t("admin.admins.form.submit")}
      </Button>
    </form>
  );
}
