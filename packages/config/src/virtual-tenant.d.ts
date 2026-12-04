/** Vite/Astro eklentisinin verdiği sanal modül: `TENANT` için public tenant alanları. */
declare module "virtual:tenant" {
  const tenant: import("./index.ts").PublicTenant;
  export default tenant;
  /** `html:root{--accent:…;--on-accent:…}` */
  export const accentStyle: string;
}
