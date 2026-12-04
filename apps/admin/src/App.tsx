import { useTranslation } from "@cma/i18n/react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthProvider.tsx";
import { Shell } from "./layout/Shell.tsx";
import { AUTH_PATHS, ROUTES, homeFor } from "./navigation.ts";
import { LoginPage } from "./pages/LoginPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { SectionPage } from "./pages/SectionPage.tsx";
import { SetPasswordPage } from "./pages/SetPasswordPage.tsx";

function Home() {
  const auth = useAuth();
  const { t } = useTranslation();
  if (auth.status === "loading") return <p className="admin-loading">{t("common.loading")}</p>;
  return auth.status === "ready" ? (
    <Navigate to={homeFor(auth.role)} replace />
  ) : (
    <Navigate to={AUTH_PATHS.login} replace />
  );
}

export function App() {
  return (
    <Routes>
      <Route path={AUTH_PATHS.login} element={<LoginPage />} />
      <Route path={AUTH_PATHS.setPassword} element={<SetPasswordPage />} />
      <Route path="/" element={<Home />} />
      <Route element={<Shell />}>
        {ROUTES.map((r) => (
          <Route key={r.key} path={`${r.path}/*`} element={<SectionPage navKey={r.key} />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
