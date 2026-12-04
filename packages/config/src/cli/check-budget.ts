/**
 * `pnpm check:budget`: uygulamaların ilk yükteki JS boyutu (gzip) bütçeyi aşmasın.
 * Bütçe her uygulamanın package.json'unda: `"cma": { "jsBudgetKb": 120 }`.
 * Menü uygulaması için kabul kriteri: 3G'de QR → giriş → menü 4 sn altında (#20).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { initialJsGzipBytes } from "../budget.ts";
import { findRepoRoot } from "../index.ts";

const repoRoot = findRepoRoot(process.cwd());
let failed = false;
for (const app of readdirSync(join(repoRoot, "apps"))) {
  const dir = join(repoRoot, "apps", app);
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    cma?: { jsBudgetKb?: number };
  };
  const budget = pkg.cma?.jsBudgetKb;
  if (!budget) continue;
  if (!existsSync(join(dir, "dist", "index.html"))) {
    console.error(`✗ ${app}: dist yok; önce TENANT=<slug> pnpm build`);
    failed = true;
    continue;
  }
  const kb = initialJsGzipBytes(join(dir, "dist")) / 1024;
  const ok = kb <= budget;
  failed ||= !ok;
  console.log(`${ok ? "✓" : "✗"} ${app}: ilk yük JS ${kb.toFixed(1)} KB gzip (bütçe ${budget} KB)`);
}
process.exit(failed ? 1 : 0);
