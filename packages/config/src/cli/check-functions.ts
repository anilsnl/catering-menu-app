/**
 * `pnpm check:functions`: format, lint and type-check every Edge Function in `supabase/functions` with the Deno
 * version pinned in `.dvmrc`, and fail on an import that does not name an exact version (#168).
 * Each function is checked from its own folder, so its `deno.json` and `deno.lock` apply; `--frozen` fails when
 * `deno.lock` no longer matches `deno.json` instead of silently rewriting it.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listEdgeFunctions, readDenoConfig, unpinnedImports } from "../edge-functions.ts";
import { findRepoRoot } from "../index.ts";

const repoRoot = findRepoRoot(process.cwd());
const pinned = readFileSync(join(repoRoot, ".dvmrc"), "utf8").trim();

const version = spawnSync("deno", ["--version"], { encoding: "utf8" });
if (version.error) {
  console.error(`✗ Deno is not installed. Install ${pinned}: npm install --global deno@${pinned}`);
  process.exit(1);
}
const installed = /^deno (\S+)/.exec(version.stdout)?.[1];
if (installed !== pinned) {
  console.error(
    `✗ Deno ${installed} is installed, but .dvmrc pins ${pinned} (format and lint differ by version).`,
  );
  process.exit(1);
}

const commands = [["fmt", "--check"], ["lint"], ["check", "--frozen", "index.ts"]];

let failed = false;
for (const name of listEdgeFunctions(repoRoot)) {
  const dir = join(repoRoot, "supabase/functions", name);
  const unpinned = unpinnedImports(readDenoConfig(dir));
  if (unpinned.length) {
    console.error(`✗ ${name}: imports without an exact version: ${unpinned.join(", ")}`);
    failed = true;
  }
  if (!existsSync(join(dir, "deno.lock"))) {
    console.error(
      `✗ ${name}: no deno.lock; run \`deno install --entrypoint index.ts\` in its folder and commit it`,
    );
    failed = true;
  }
  for (const args of commands) {
    const { status } = spawnSync("deno", args, { cwd: dir, stdio: "inherit" });
    if (status !== 0) {
      console.error(`✗ ${name}: deno ${args.join(" ")}`);
      failed = true;
    }
  }
}
console.log(
  failed
    ? "Edge Function checks failed."
    : `✓ Edge Functions pass deno fmt, lint and check (Deno ${pinned}).`,
);
process.exit(failed ? 1 : 0);
