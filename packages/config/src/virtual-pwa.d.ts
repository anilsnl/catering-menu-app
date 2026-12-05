/** Virtual module from the Vite plugin (`tenantPlugin({ pwa })`): the app's base web manifest (#24). */
declare module "virtual:pwa" {
  export const manifest: import("./manifest.ts").WebManifest;
}
