import { useTranslation } from "@cma/i18n/react";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { loadMenu } from "./menu/load.ts";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ScanPage } from "./pages/ScanPage.tsx";

const MenuRoot = lazy(() => loadMenu().then((m) => ({ default: m.MenuRoot })));
const MenuPage = lazy(() => loadMenu().then((m) => ({ default: m.MenuPage })));
const ConfirmPage = lazy(() => loadMenu().then((m) => ({ default: m.ConfirmPage })));

function Loading() {
  const { t } = useTranslation();
  return (
    <p className="menu-loading" role="status">
      {t("common.loading")}
    </p>
  );
}

export function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<ScanPage />} />
        <Route path="/:firmSlug" element={<LoginPage />} />
        <Route path="/:firmSlug/menu" element={<MenuRoot />}>
          <Route index element={<MenuPage />} />
          <Route path="onay" element={<ConfirmPage />} />
        </Route>
        <Route path="*" element={<ScanPage />} />
      </Routes>
    </Suspense>
  );
}
