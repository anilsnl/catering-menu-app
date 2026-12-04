import { tenantPlugin } from "@cma/config/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// TENANT=<slug> zorunlu: tenants/<slug>/tenant.json → virtual:tenant, başlık, favicon, --accent
export default defineConfig({
  plugins: [tenantPlugin(), react()],
});
