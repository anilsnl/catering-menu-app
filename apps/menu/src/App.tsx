import { useTranslation } from "@cma/i18n/react";
import { lazy, Suspense } from "react";
import { RouteAnnouncer } from "@cma/ui";
import { Route, Routes, useLocation } from "react-router-dom";
import { loadMenu } from "./menu/load.ts";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ScanPage } from "./pages/ScanPage.tsx";
// PWA (#24): the install event is captured on first load and the service worker registered
import "./pwa/boot.ts";
import { PwaLayer } from "./pwa/PwaLayer.tsx";

const MenuRoot = lazy(() => loadMenu().then((m) => ({ default: m.MenuRoot })));
const MenuPage = lazy(() => loadMenu().then((m) => ({ default: m.MenuPage })));
const ConfirmPage = lazy(() => loadMenu().then((m) => ({ default: m.ConfirmPage })));
// Firma koduyla doğrudan bağlantı (#77): nadiren açılır, ilk yüke girmez
const CodePage = lazy(() => import("./pages/CodePage.tsx").then((m) => ({ default: m.CodePage })));

function Loading() {
  const { t } = useTranslation();
  return (
    <p className="menu-loading" role="status">
      {t("common.loading")}
    </p>
  );
}

export function App() {
  const { pathname } = useLocation();
  return (
    <>
      <AppRoutes />
      {/* Sayfa değişimini ekran okuyucuya duyurur, odağı h1'e taşır (#65). Gün ve detay (?gun, ?yemek) sayfa değişimi sayılmaz. */}
      <RouteAnnouncer routeKey={pathname} />
      {/* Per-firm manifest, offline screen, update notice and install card (#24) */}
      <PwaLayer />
    </>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<ScanPage />} />
        <Route path="/k/:code" element={<CodePage />} />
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
