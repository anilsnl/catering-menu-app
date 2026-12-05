import { useTranslation } from "@cma/i18n/react";
import { formatFirmCodeInput, normalizeFirmCode } from "@cma/supabase/firm-code";
import { Button, TextField } from "@cma/ui";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { firmCodeLogin } from "../api.ts";
import { codeErrorMessage, loginPath } from "../firmCode.ts";
import "./code.css";

const INPUT_ID = "firm-code";
const focusInput = () => document.getElementById(INPUT_ID)?.focus();

/**
 * QR okutamayan cihaz için firma kodu (#77). Tek, büyük alan; yazarken büyük harf ve otomatik tire.
 * Biçimsiz kod sunucuya gitmez; geçerliyse firmanın giriş ekranına geçilir.
 */
export function FirmCodeForm({
  intro = true,
  onFound,
}: {
  /** Show the "or" divider, heading and hint; off where the page itself asks for the code. */
  intro?: boolean;
  /** Called with the resolved firm instead of opening its sign-in page (default). */
  onFound?: (slug: string, qr: string) => void;
} = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const code = normalizeFirmCode(value);
    if (!code) {
      setError(t("menu.code.format"));
      focusInput();
      return;
    }
    setError("");
    setBusy(true);
    try {
      const r = await firmCodeLogin(code);
      if (r.ok) {
        if (onFound) onFound(r.slug, r.qr_token);
        else navigate(loginPath(r.slug, r.qr_token));
        return;
      }
      setError(codeErrorMessage(t, r));
    } catch {
      setError(t("menu.login.network"));
    } finally {
      setBusy(false);
    }
    focusInput();
  }

  return (
    <section
      className="menu-code"
      aria-labelledby={intro ? "firm-code-title" : undefined}
      aria-label={intro ? undefined : t("menu.code.title")}
    >
      {intro ? (
        <>
          <p className="menu-code__or" aria-hidden="true">
            <span>{t("menu.code.or")}</span>
          </p>
          <h2 id="firm-code-title" className="menu-code__title">
            {t("menu.code.title")}
          </h2>
          <p className="secondary">{t("menu.code.body")}</p>
        </>
      ) : null}
      <form className="menu-form" onSubmit={(e) => void submit(e)} noValidate>
        <TextField
          id={INPUT_ID}
          className="menu-code__field"
          label={t("menu.code.label")}
          placeholder={t("menu.code.placeholder")}
          size="lg"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={7}
          value={value}
          onChange={(e) => {
            setValue(formatFirmCodeInput(e.target.value));
            if (error) setError("");
          }}
          error={error || undefined}
        />
        {busy ? (
          <p className="visually-hidden" role="status">
            {t("menu.code.checkingStatus")}
          </p>
        ) : null}
        <Button type="submit" variant="primary" size="lg" block aria-disabled={busy || undefined}>
          {busy ? t("menu.code.checking") : t("menu.code.submit")}
        </Button>
      </form>
    </section>
  );
}
