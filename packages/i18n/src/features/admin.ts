import type { Dict } from "../resources.ts";

/**
 * Admin uygulamasının özellik sözlükleri (`locales/features/admin-<özellik>.<dil>.json`).
 * Yalnızca admin içe aktarır; menü uygulamasının paketine girmez (#75).
 */
const files: Record<string, Dict> = import.meta.glob<Dict>("../locales/features/admin-*.json", {
  eager: true,
  import: "default",
});

export default files;
