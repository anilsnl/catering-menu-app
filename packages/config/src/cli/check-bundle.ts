/**
 * `pnpm check:bundle`: build çıktılarında (`apps/<app>/dist`) secret izi arar.
 * Aynı kontrol build sırasında Vite eklentisi ve Astro entegrasyonu tarafından da yapılır.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { findRepoRoot } from "../index.ts";
import { scanDirForSecrets } from "../secrets.ts";

const repoRoot = findRepoRoot(process.cwd());
const dists = readdirSync(join(repoRoot, "apps"))
  .map((app) => join(repoRoot, "apps", app, "dist"))
  .filter((d) => existsSync(d));

if (dists.length === 0) {
  console.error("apps/*/dist yok; önce TENANT=<slug> pnpm build çalıştırın.");
  process.exit(1);
}
const hits = dists.flatMap((d) => scanDirForSecrets(d));
for (const h of hits) console.error(`✗ ${h}`);
console.log(
  hits.length ? `${hits.length} secret izi bulundu.` : `✓ ${dists.length} build çıktısında secret izi yok.`,
);
process.exit(hits.length ? 1 : 0);
