import { useTranslation } from "@cma/i18n/react";
import { Button, GlassCard } from "@cma/ui";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { PageHeader } from "../layout/PageHeader.tsx";
import { AUTH_PATHS } from "../navigation.ts";
import { AuthLayout } from "../pages/AuthLayout.tsx";
import { supabase } from "../supabase.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { useFocusHeadingOnMount, useRecovery } from "./focus.ts";

/**
 * Route-level boundary around a feature page: a render error replaces only the page with the usual
 * "error + retry" card; the shell stays usable. Navigating to another address clears the error.
 */
export function PageErrorBoundary({ navKey, children }: { navKey: string; children: ReactNode }) {
  const { pathname, search } = useLocation();
  return (
    <ErrorBoundary
      resetKey={pathname + search}
      fallback={(reset) => <PageError navKey={navKey} retry={reset} />}
    >
      {children}
    </ErrorBoundary>
  );
}

function PageError({ navKey, retry }: { navKey: string; retry: () => void }) {
  const { t } = useTranslation();
  const recovery = useRecovery();
  useFocusHeadingOnMount();
  return (
    <>
      <PageHeader title={t(`admin.nav.${navKey}`)} />
      <GlassCard padding="md" className="admin-notice">
        <p role="alert">{t("admin.errors.page")}</p>
        <div className="admin-actions">
          <Button
            onClick={() => {
              recovery.expect();
              retry();
            }}
          >
            {t("common.retry")}
          </Button>
          {/* A page whose code failed to load (a deploy replaced it) stays failed until the page reloads */}
          <Button variant="plain" onClick={() => window.location.reload()}>
            {t("admin.errors.reload")}
          </Button>
        </div>
      </GlassCard>
    </>
  );
}

/** App-level boundary: anything outside a feature page (shell, sign-in screens) that throws while rendering. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={() => <AppError />}>{children}</ErrorBoundary>;
}

/**
 * Ends the session and opens the sign-in page with a full load: the React tree (router, auth) is gone. If the
 * server cannot be reached, the local session is still removed.
 */
async function signOutAndRestart() {
  const { error } = await supabase.auth.signOut();
  if (error) await supabase.auth.signOut({ scope: "local" });
  window.location.assign(AUTH_PATHS.login);
}

function AppError() {
  const { t } = useTranslation();
  useFocusHeadingOnMount();
  return (
    <AuthLayout title={t("admin.errors.appTitle")}>
      <p role="alert">{t("admin.errors.appBody")}</p>
      <div className="admin-form">
        <Button variant="primary" size="lg" block onClick={() => window.location.reload()}>
          {t("admin.errors.reload")}
        </Button>
        {/* If this account's own data causes the error, every reload fails the same way */}
        <Button variant="plain" onClick={() => void signOutAndRestart()}>
          {t("common.signOut")}
        </Button>
      </div>
    </AuthLayout>
  );
}
