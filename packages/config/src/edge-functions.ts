/**
 * Supabase Edge Functions (`supabase/functions/<name>/`): each one has an `index.ts` entry point and a `deno.json`
 * whose import map must name exact versions, so two deploys of the same commit run the same dependency code (#168).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type DenoConfig = { imports?: Record<string, string>; fmt?: unknown; lint?: unknown };

/** Function names (folders with an `index.ts`), sorted. */
export function listEdgeFunctions(repoRoot: string): string[] {
  const dir = join(repoRoot, "supabase/functions");
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "index.ts")))
    .map((entry) => entry.name)
    .sort();
}

export function readDenoConfig(functionDir: string): DenoConfig {
  return JSON.parse(readFileSync(join(functionDir, "deno.json"), "utf8")) as DenoConfig;
}

// `npm:` or `jsr:` package, `@` and an exact semver (optional prerelease), then an optional subpath.
const EXACT = /^(npm|jsr):(@[\w.-]+\/)?[\w.-]+@\d+\.\d+\.\d+(-[\w.]+)?(\/.*)?$/;

/** Import-map entries that do not pin one exact version, as `name → specifier`. */
export function unpinnedImports(config: DenoConfig): string[] {
  return Object.entries(config.imports ?? {})
    .filter(([, specifier]) => !EXACT.test(specifier))
    .map(([name, specifier]) => `${name} → ${specifier}`);
}
