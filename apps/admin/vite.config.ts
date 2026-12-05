import { t } from "@cma/i18n";
import { tenantPlugin } from "@cma/config/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// TENANT=<slug> zorunlu: tenants/<slug>/tenant.json → virtual:tenant, başlık, favicon, --accent
// PWA (#24): installable on tablets; the service worker precaches the shell and initial load (other chunks on use)
export default defineConfig({
  plugins: [
    tenantPlugin({
      pwa: {
        precache: "initial",
        name: (tenant) => `${tenant.name} ${t("admin.subtitle", tenant.i18n.defaultLocale)}`,
        shortName: (tenant) => t("admin.subtitle", tenant.i18n.defaultLocale),
        description: (tenant) => t("admin.title", tenant.i18n.defaultLocale),
      },
    }),
    react(),
  ],
});
