import "@cma/ui/tokens.css";
import "@cma/ui/components.css";
import "./admin.css";
import { I18nextProvider } from "@cma/i18n/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { AppErrorBoundary } from "./errors/fallbacks";
import { i18n } from "./i18n";
import { UpdateToast } from "./pwa/UpdateToast";
import { startServiceWorker } from "./pwa/update";

// PWA (#24): installable on tablets; a notice when a new version is ready
startServiceWorker();

const root = document.getElementById("root");
if (!root) throw new Error("#root bulunamadı");

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <AppErrorBoundary>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
          <UpdateToast />
        </BrowserRouter>
      </AppErrorBoundary>
    </I18nextProvider>
  </StrictMode>,
);
