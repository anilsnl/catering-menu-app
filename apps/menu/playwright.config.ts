import { defineConfig, devices } from "@playwright/test";

// Menü giriş ekranı (#20): build çıktısı `vite preview` ile sunulur; testler `_headers`'taki CSP'yi
// uygular (e2e/fixtures.ts). RPC istekleri taklit edilir, ağa çıkılmaz.
// Paralel çalışmalar (ör. ayrı worktree'ler) çakışmasın diye değiştirilebilir
const PORT = Number(process.env.E2E_PORT ?? 5181);

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  // Service worker yalnızca PWA testlerinde açılır (pwa.spec.ts): SW'nin ele aldığı istekler page.route'a
  // (CSP uygulaması, Supabase taklidi) uğramaz.
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: "chrome",
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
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
    command: `vite build --logLevel warn && vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    env: { TENANT: process.env.TENANT ?? "aroma-yemek" },
    // Önceki çalıştırmanın sunucusu eski build'i sunmasın: her seferinde yeniden build
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
