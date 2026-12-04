import type { Dict } from "../resources.ts";

/**
 * Menü (çalışan) uygulamasının özellik sözlükleri (`locales/features/menu-<özellik>.<dil>.json`).
 * Yalnızca menü içe aktarır; admin metinleri telefondaki pakete girmez (#75).
 */
const files: Record<string, Dict> = import.meta.glob<Dict>("../locales/features/menu-*.json", {
  eager: true,
  import: "default",
});

export default files;
