import { useTranslation } from "@cma/i18n/react";
import { Button, GlassCard } from "@cma/ui";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { PageHeader } from "../layout/PageHeader.tsx";
import { AuthLayout } from "../pages/AuthLayout.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

/**
 * Route-level boundary around a feature page: a render error replaces only the page with the usual
 * "load error + retry" card; the shell stays usable. Navigating to another address clears the error.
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
  return (
    <>
      <PageHeader title={t(`admin.nav.${navKey}`)} />
      <GlassCard padding="md" className="admin-notice">
        <p role="alert">{t("admin.errors.page")}</p>
        <Button onClick={retry}>{t("common.retry")}</Button>
      </GlassCard>
    </>
  );
}

/** App-level boundary: anything outside a feature page (shell, sign-in screens) that throws while rendering. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={() => <AppError />}>{children}</ErrorBoundary>;
}

function AppError() {
  const { t } = useTranslation();
  return (
    <AuthLayout title={t("admin.errors.appTitle")}>
      <p role="alert">{t("admin.errors.appBody")}</p>
      <Button variant="primary" size="lg" block onClick={() => window.location.reload()}>
        {t("admin.errors.reload")}
      </Button>
    </AuthLayout>
  );
}
