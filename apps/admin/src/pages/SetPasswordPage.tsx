import { useTranslation } from "@cma/i18n/react";
import { Button, TextField } from "@cma/ui";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.tsx";
import { AUTH_PATHS } from "../navigation.ts";
import { supabase } from "../supabase.ts";
import { AuthLayout } from "./AuthLayout.tsx";

/** Supabase Auth'taki `minimum_password_length` ile aynı (supabase/config.jsonc, Dashboard). */
export const MIN_PASSWORD = 10;

/**
 * Where invitation and password-reset links land. The Supabase client takes the link's session from the
 * address; only without a session is the link invalid or expired. Setting a password needs the session alone,
 * so a failed profile load (`status: "error"`) still shows the form; "/" offers the retry afterwards.
 */
export function SetPasswordPage() {
  const auth = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (auth.status === "loading")
    return (
      <p className="admin-loading" role="status">
        {t("common.loading")}
      </p>
    );

  if (auth.status === "signedOut") {
    return (
      <AuthLayout title={t("admin.auth.setPasswordTitle")}>
        <p className="cma-field__error" role="alert">
          {t("admin.auth.linkInvalid")}
        </p>
        <Link className="cma-btn cma-btn--secondary cma-btn--md" to={AUTH_PATHS.login}>
          {t("admin.auth.backToLogin")}
        </Link>
      </AuthLayout>
    );
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setError(t("admin.auth.tooShort", { min: MIN_PASSWORD }));
    if (password !== confirm) return setError(t("admin.auth.mismatch"));
    setBusy(true);
    setError(undefined);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err)
      return setError(
        err.code === "weak_password"
          ? t("admin.auth.tooShort", { min: MIN_PASSWORD })
          : t("admin.auth.error"),
      );
    navigate("/", { replace: true });
  }

  return (
    <AuthLayout title={t("admin.auth.setPasswordTitle")}>
      <form className="admin-form" onSubmit={(e) => void save(e)} noValidate>
        <TextField
          label={t("admin.auth.newPassword")}
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
          hint={t("admin.auth.passwordHint", { min: MIN_PASSWORD })}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextField
          label={t("admin.auth.confirmPassword")}
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={error}
        />
        <Button type="submit" variant="primary" size="lg" block disabled={busy || !password || !confirm}>
          {t("admin.auth.savePassword")}
        </Button>
      </form>
    </AuthLayout>
  );
}
