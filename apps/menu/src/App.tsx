import { Route, Routes } from "react-router-dom";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ScanPage } from "./pages/ScanPage.tsx";
import { WelcomePage } from "./pages/WelcomePage.tsx";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<ScanPage />} />
      <Route path="/:firmSlug" element={<LoginPage />} />
      <Route path="/:firmSlug/menu" element={<WelcomePage />} />
      <Route path="*" element={<ScanPage />} />
    </Routes>
  );
}
