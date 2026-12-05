import { t } from "@cma/i18n";
import { tenantPlugin } from "@cma/config/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// TENANT=<slug> zorunlu: tenants/<slug>/tenant.json → virtual:tenant, başlık, favicon, --accent
// PWA (#24): manifest + service worker (whole build precached); the per-firm manifest is created at runtime (blob:)
export default defineConfig({
  plugins: [
    tenantPlugin({
      pwa: {
        precache: "all",
        dynamicManifest: true,
        description: (tenant) => t("menu.title", tenant.i18n.defaultLocale),
      },
    }),
    react(),
  ],
});
