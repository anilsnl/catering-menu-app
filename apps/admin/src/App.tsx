import { useTranslation } from "@cma/i18n/react";
import { Suspense } from "react";
import { RouteAnnouncer } from "@cma/ui";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthErrorScreen } from "./auth/AuthErrorScreen.tsx";
import { useAuth } from "./auth/AuthProvider.tsx";
import { PageErrorBoundary } from "./errors/fallbacks.tsx";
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
  const { t } = useTranslation();
  if (auth.status === "loading") return <p className="admin-loading">{t("common.loading")}</p>;
  if (auth.status === "error") return <AuthErrorScreen />;
  return auth.status === "ready" ? (
    <Navigate to={homeFor(auth.role)} replace />
  ) : (
    <Navigate to={AUTH_PATHS.login} replace />
  );
}

export function App() {
  const { pathname } = useLocation();
  return (
    <>
      <AppRoutes />
      {/* Sayfa değişimini ekran okuyucuya duyurur, odağı h1'e taşır (#65) */}
      <RouteAnnouncer routeKey={pathname} />
    </>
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
