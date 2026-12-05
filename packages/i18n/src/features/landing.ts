import type { Dict } from "../resources.ts";

/**
 * Landing (Astro, build time) feature dictionaries (`locales/features/landing-<feature>.<locale>.json`).
 * Imported only by the landing; texts are written into static HTML and no JS dictionary reaches the
 * client (#29).
 */
const files: Record<string, Dict> = import.meta.glob<Dict>("../locales/features/landing-*.json", {
  eager: true,
  import: "default",
});

export default files;
