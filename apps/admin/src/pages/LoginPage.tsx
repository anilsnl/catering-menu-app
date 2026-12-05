import { useTranslation } from "@cma/i18n/react";
import { Button, TextField } from "@cma/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { AuthErrorScreen } from "../auth/AuthErrorScreen.tsx";
import { useAuth } from "../auth/AuthProvider.tsx";
import { AUTH_PATHS, homeFor } from "../navigation.ts";
import { supabase } from "../supabase.ts";
import { AuthLayout } from "./AuthLayout.tsx";

type Mode = "login" | "forgot" | "sent";

export function LoginPage() {
  const auth = useAuth();
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const sentMessage = useRef<HTMLParagraphElement>(null);
  const shownMode = useRef(mode);

  // Login, "forgot password" and "sent" are views on one route, so RouteAnnouncer does not run. The button that was
  // pressed is gone, so move focus into the new view instead of letting it fall to <body>: to its heading, or for
  // "sent" to the result itself, which is then read once (a live region changing as focus moves is often cut off).
  useEffect(() => {
    if (shownMode.current === mode) return;
    shownMode.current = mode;
    (mode === "sent" ? sentMessage : heading).current?.focus();
  }, [mode]);

  if (auth.status === "ready") return <Navigate to={homeFor(auth.role)} replace />;

  async function login(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err)
      setError(
        err.code === "invalid_credentials" || err.status === 400
          ? t("admin.auth.invalid")
          : t("admin.auth.error"),
      );
  }

  async function forgot(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}${AUTH_PATHS.setPassword}`,
    });
    setBusy(false);
    // Hesabın var olup olmadığı söylenmez: hız sınırı dışında her durumda aynı mesaj
    if (err && err.status === 429) setError(t("admin.auth.error"));
    else setMode("sent");
  }

  if (auth.status === "error") return <AuthErrorScreen />;

  if (auth.status === "noProfile") {
    return (
      <AuthLayout title={t("admin.auth.title")}>
        <p className="cma-field__error" role="alert">
          {t("admin.auth.noProfile")}
        </p>
        <Button onClick={() => void auth.signOut()}>{t("common.signOut")}</Button>
      </AuthLayout>
    );
  }

  if (mode === "forgot" || mode === "sent") {
    return (
      <AuthLayout title={t("admin.auth.forgotTitle")} headingRef={heading}>
        {mode === "sent" ? (
          <>
            <p ref={sentMessage} tabIndex={-1} className="secondary admin-auth__result">
              {t("admin.auth.resetSent")}
            </p>
            <Button onClick={() => setMode("login")}>{t("admin.auth.backToLogin")}</Button>
          </>
        ) : (
          <form className="admin-form" onSubmit={(e) => void forgot(e)} noValidate>
            <p className="secondary">{t("admin.auth.forgotBody")}</p>
            <TextField
              label={t("admin.auth.email")}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error}
            />
            <Button type="submit" variant="primary" size="lg" block disabled={busy || !email}>
              {t("admin.auth.resetSubmit")}
            </Button>
            <Button variant="plain" onClick={() => setMode("login")}>
              {t("admin.auth.backToLogin")}
            </Button>
          </form>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("admin.auth.title")} headingRef={heading}>
      <form className="admin-form" onSubmit={(e) => void login(e)} noValidate>
        <TextField
          label={t("admin.auth.email")}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label={t("admin.auth.password")}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error}
        />
        <Button type="submit" variant="primary" size="lg" block disabled={busy || !email || !password}>
          {t("admin.auth.submit")}
        </Button>
        <Button variant="plain" onClick={() => setMode("forgot")}>
          {t("admin.auth.forgot")}
        </Button>
      </form>
    </AuthLayout>
  );
}
