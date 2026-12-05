import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadTenant } from "./index.ts";

/**
 * CLAUDE.md: "Kodda tenant adı, domain ya da renk sabitlenmez."
 * Uygulama ve paket kaynaklarında her tenant'ın ayırt edici değerleri aranır.
 * Vurgu rengi yalnızca uygulamalarda aranır: packages/ui token'larındaki sistem renkleri
 * bir tenant'ın vurgusuyla tesadüfen aynı olabilir.
 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const SKIP_DIRS = new Set(["node_modules", "dist", ".astro", ".turbo", "test-results", "playwright-report"]);
const CODE = /\.(ts|tsx|mts|mjs|js|jsx|astro|html|css|json)$/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return SKIP_DIRS.has(name) ? [] : walk(p);
    return CODE.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

const appFiles = walk(join(repoRoot, "apps"));
const packageFiles = readdirSync(join(repoRoot, "packages")).flatMap((pkg) =>
  walk(join(repoRoot, "packages", pkg, "src")),
);

const tenants = readdirSync(join(repoRoot, "tenants")).map((slug) => loadTenant(slug, repoRoot));

describe.each(tenants.map((t) => [t.slug, t] as const))("%s değerleri kodda geçmez", (_slug, t) => {
  const values = [
    t.name,
    t.domains.root,
    t.cloudflare.zoneName,
    t.supabase.url,
    t.supabase.projectRef,
    t.supabase.anonKey,
  ].filter((v): v is string => typeof v === "string" && v.length >= 4);

  const hits = (files: string[], needles: string[]) =>
    files.flatMap((f) => {
      const text = readFileSync(f, "utf8").toLowerCase();
      return needles
        .filter((n) => text.includes(n.toLowerCase()))
        .map((n) => `${relative(repoRoot, f)}: ${n}`);
    });

  it("ad, domain ve Supabase değerleri (apps/*, packages/*/src)", () => {
    expect(hits([...appFiles, ...packageFiles], values)).toEqual([]);
  });

  it("vurgu rengi (apps/*)", () => {
    expect(hits(appFiles, [t.brand.accent])).toEqual([]);
  });
});
