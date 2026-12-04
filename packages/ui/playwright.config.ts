import { defineConfig, devices } from "@playwright/test";

// Bileşen önizleme sayfasında erişilebilirlik ve etkileşim testleri (#4).
// Tarayıcı indirilmez: yerelde ve CI'da (ubuntu-latest) kurulu Google Chrome kullanılır.
const PORT = Number(process.env.E2E_PORT ?? 6106);

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    {
      name: "masaustu",
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 900 } },
    },
    {
      name: "mobil",
      use: { ...devices["Pixel 7"], channel: "chrome", viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: `vite --config preview/vite.config.ts --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
