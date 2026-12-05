import { useTranslation } from "@cma/i18n/react";
import { Suspense, useMemo, useRef, useState } from "react";
import { RouteAnnouncer } from "@cma/ui";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthErrorScreen } from "./auth/AuthErrorScreen.tsx";
import { useAuth } from "./auth/AuthProvider.tsx";
import { PageErrorBoundary } from "./errors/fallbacks.tsx";
import { RecoveredPageMarker, RecoveryProvider, useAuthRecovery, type Recovery } from "./errors/focus.ts";
import { featurePages } from "./features/registry.ts";
import { Shell } from "./layout/Shell.tsx";
import { AUTH_PATHS, ROUTES, homeFor } from "./navigation.ts";
import { LoginPage } from "./pages/LoginPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { SectionPage } from "./pages/SectionPage.tsx";
import { SetPasswordPage } from "./pages/SetPasswordPage.tsx";

function Loading() {
  const { t } = useTranslation();
  return (
    <p className="admin-loading" role="status">
      {t("common.loading")}
    </p>
  );
}

function Home() {
  const auth = useAuth();
  if (auth.status === "loading") return <Loading />;
  if (auth.status === "error") return <AuthErrorScreen />;
  return auth.status === "ready" ? (
    <Navigate to={homeFor(auth.role)} replace />
  ) : (
    <Navigate to={AUTH_PATHS.login} replace />
  );
}

export function App() {
  const { pathname } = useLocation();
  const auth = useAuth();
  // A successful retry swaps the content in place; it is announced like a route change once the page is shown (#211)
  const [recoveries, setRecoveries] = useState(0);
  const pending = useRef(false);
  const recovery = useMemo<Recovery>(
    () => ({
      expect: () => {
        pending.current = true;
      },
      cancel: () => {
        pending.current = false;
      },
      pageShown: () => {
        if (!pending.current) return;
        pending.current = false;
        setRecoveries((n) => n + 1);
      },
    }),
    [],
  );
  useAuthRecovery(auth.status, recovery);
  return (
    <RecoveryProvider value={recovery}>
      <AppRoutes />
      {/* Announces a page change to screen readers and moves focus to the h1 (#65) */}
      <RouteAnnouncer routeKey={`${pathname}#${recoveries}`} />
    </RecoveryProvider>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path={AUTH_PATHS.login} element={<LoginPage />} />
      <Route path={AUTH_PATHS.setPassword} element={<SetPasswordPage />} />
      <Route path="/" element={<Home />} />
      <Route element={<Shell />}>
        {ROUTES.map((r) => {
          const Page = featurePages[r.key];
          return (
            <Route
              key={r.key}
              path={`${r.path}/*`}
              element={
                Page ? (
                  <Suspense fallback={<Loading />}>
                    <PageErrorBoundary navKey={r.key}>
                      <Page />
                      <RecoveredPageMarker />
                    </PageErrorBoundary>
                  </Suspense>
                ) : (
                  <SectionPage navKey={r.key} />
                )
              }
            />
          );
        })}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
