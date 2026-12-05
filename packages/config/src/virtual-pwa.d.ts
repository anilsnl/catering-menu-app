/** Vite eklentisinin verdiği sanal modül (`tenantPlugin({ pwa })`): uygulamanın temel web manifesti (#24). */
declare module "virtual:pwa" {
  export const manifest: import("./manifest.ts").WebManifest;
}
