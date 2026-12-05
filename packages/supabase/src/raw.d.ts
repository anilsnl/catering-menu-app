/** Vitest (Vite) `?raw` içe aktarımı: dosyanın metni. Testlerde migration ile uyumu denetlemek için. */
declare module "*.sql?raw" {
  const text: string;
  export default text;
}
