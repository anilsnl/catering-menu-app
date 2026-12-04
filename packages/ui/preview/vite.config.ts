import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Bileşen önizleme sayfası (#4): `pnpm --filter @cma/ui preview`. Playwright testleri de bunu kullanır.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  server: { port: 6106 },
});
