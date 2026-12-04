import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/** index.html'in ilk yükte istediği JS dosyaları (giriş betiği + modulepreload). */
export function initialScripts(html: string): string[] {
  const srcs = [...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)].map((m) => m[1]!);
  const preloads = [...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map((m) => m[1]!);
  return [...new Set([...srcs, ...preloads])].filter((p) => p.startsWith("/"));
}

/** İlk yükteki JS'in gzip boyutu (bayt). */
export function initialJsGzipBytes(distDir: string): number {
  const html = readFileSync(join(distDir, "index.html"), "utf8");
  return initialScripts(html).reduce((sum, p) => sum + gzipSync(readFileSync(join(distDir, p))).length, 0);
}
