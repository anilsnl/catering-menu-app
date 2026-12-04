import { useTranslation } from "@cma/i18n/react";
import type { FirmCodeLogin } from "@cma/supabase";
import { firmCodeFromPath } from "@cma/supabase/firm-code";
import { Button, GlassCard } from "@cma/ui";
import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { firmCodeLogin } from "../api.ts";
import { MenuLayout } from "../components/MenuLayout.tsx";
import { loginPath } from "../firmCode.ts";
import { formatCountdown } from "../session.ts";

type State = { key: string; result: FirmCodeLogin | "error" };

/**
 * Doğrudan bağlantı `menu.<alan-adı>/k/<kod>` (#77). Kod çözülünce firmanın normal giriş ekranına geçilir;
 * geçersiz, pasif ya da kilitliyse açıklayıcı ekran. Tembel yüklenir (menü paketi bütçesi).
 */
export function CodePage() {
  const { t } = useTranslation();
  const code = firmCodeFromPath(useParams().code);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const key = `${code}|${attempt}`;

  useEffect(() => {
    if (!code) return;
    const ctrl = new AbortController();
    firmCodeLogin(code, ctrl.signal)
      .then((result) => setState({ key, result }))
      .catch((e: Error) => e.name !== "AbortError" && setState({ key, result: "error" }));
    return () => ctrl.abort();
  }, [code, key]);

  const result = !code
    ? ({ ok: false, error: "invalid" } as const)
    : state?.key === key
      ? state.result
      : null;

  if (result === null) {
    return (
      <MenuLayout title={t("menu.title")}>
        <p className="menu-loading" role="status">
          {t("common.loading")}
        </p>
      </MenuLayout>
    );
  }
  if (result !== "error" && result.ok)
    return <Navigate to={loginPath(result.slug, result.qr_token)} replace />;

  const title =
    result === "error"
      ? t("menu.firm.loadError")
      : result.error === "inactive"
        ? t("menu.firm.inactiveTitle", { firm: result.firm.name })
        : result.error === "locked"
          ? t("menu.code.lockedTitle")
          : t("menu.code.invalidTitle");
  return (
    <MenuLayout title={title}>
      <GlassCard className="menu-card" padding="lg">
        <h1 className="menu-title">{title}</h1>
        {result === "error" ? (
          <Button onClick={() => setAttempt((a) => a + 1)}>{t("common.retry")}</Button>
        ) : (
          <>
            <p className="secondary">
              {result.error === "inactive"
                ? t("menu.firm.inactiveBody")
                : result.error === "locked"
                  ? t("menu.code.locked", { time: formatCountdown(result.retry_after) })
                  : t("menu.code.invalidBody")}
            </p>
            {result.error !== "inactive" ? (
              <Link className="menu-link" to="/">
                {t("menu.code.again")}
              </Link>
            ) : null}
          </>
        )}
      </GlassCard>
    </MenuLayout>
  );
}
