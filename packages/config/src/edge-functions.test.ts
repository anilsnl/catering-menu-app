import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoRoot } from "./index.ts";
import { listEdgeFunctions, readDenoConfig, unpinnedImports } from "./edge-functions.ts";

const repoRoot = findRepoRoot(import.meta.dirname);

describe("unpinnedImports", () => {
  it.each([
    "npm:@supabase/supabase-js@2.120.0",
    "jsr:@std/assert@1.0.13",
    "npm:preact@10.26.4/hooks",
    "npm:zod@4.0.0-beta.1",
  ])("accepts an exact version: %s", (specifier) => {
    expect(unpinnedImports({ imports: { dep: specifier } })).toEqual([]);
  });

  it.each([
    "npm:@supabase/supabase-js@2",
    "npm:@supabase/supabase-js@2.120",
    "npm:@supabase/supabase-js@^2.120.0",
    "npm:@supabase/supabase-js@~2.120.0",
    "npm:@supabase/supabase-js",
    "jsr:@std/assert",
    "https://esm.sh/@supabase/supabase-js@2.120.0",
  ])("rejects a floating or unpinnable specifier: %s", (specifier) => {
    expect(unpinnedImports({ imports: { dep: specifier } })).toEqual([`dep → ${specifier}`]);
  });

  it("accepts a config without imports", () => {
    expect(unpinnedImports({})).toEqual([]);
  });
});

describe("Edge Functions in supabase/functions", () => {
  const functions = listEdgeFunctions(repoRoot);

  it("finds the deployed functions", () => {
    expect(functions).toEqual(expect.arrayContaining(["invite-user", "publish-landing"]));
  });

  it.each(functions)("%s pins every import to an exact version and commits its deno.lock", (name) => {
    const dir = join(repoRoot, "supabase/functions", name);
    expect(unpinnedImports(readDenoConfig(dir))).toEqual([]);
    expect(existsSync(join(dir, "deno.lock"))).toBe(true);
  });

  it("every function shares one format and lint configuration", () => {
    const style = (name: string) => {
      const { fmt, lint } = readDenoConfig(join(repoRoot, "supabase/functions", name));
      return { fmt, lint };
    };
    expect(style(functions[0]!).fmt).toBeDefined();
    for (const name of functions) expect(style(name), name).toEqual(style(functions[0]!));
  });

  it("CI and local runs use the Deno version pinned in .dvmrc", () => {
    expect(readFileSync(join(repoRoot, ".dvmrc"), "utf8").trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
