import { tenantIntegration } from "@cma/config/astro";
import { defineConfig } from "astro/config";

// TENANT=<slug> zorunlu (dev ve build). i18n.defaultLocale ve i18n.locales tenant.json'dan gelir.
export default defineConfig({
  output: "static",
  integrations: [tenantIntegration()],
});
