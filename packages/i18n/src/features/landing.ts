import type { Dict } from "../resources.ts";

/**
 * Landing (Astro, build zamanı) özellik sözlükleri (`locales/features/landing-<özellik>.<dil>.json`).
 * Yalnızca landing içe aktarır; metinler statik HTML'e yazılır, istemciye JS sözlüğü gitmez (#29).
 */
const files: Record<string, Dict> = import.meta.glob<Dict>("../locales/features/landing-*.json", {
  eager: true,
  import: "default",
});

export default files;
