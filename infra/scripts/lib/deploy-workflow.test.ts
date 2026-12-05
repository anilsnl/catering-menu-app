// deploy-tenant.yml'nin repo ile tutarlılığı ve güvenlik kuralları (YAML ayrıştırıcısı olmadan, satır bazlı).
// Tam doğrulama: actionlint (+ shellcheck) ve SchemaStore şeması; bkz. PR #32.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listTenants } from "../../../packages/config/src/index.ts";
import { TARGETS } from "./deploy-plan.ts";
import { findRepoRoot } from "./tenant.ts";
import { parseJobs } from "./workflow-file.ts";

const repoRoot = findRepoRoot(import.meta.dirname);
const text = readFileSync(join(repoRoot, ".github/workflows/deploy-tenant.yml"), "utf8");
const lines = text.split("\n");

const jobs = () => parseJobs(lines);

describe("deploy-tenant.yml", () => {
  it("tenant seçenekleri tenants/ klasörüyle aynı (yeni tenant eklenince workflow da güncellenmeli)", () => {
    const start = lines.findIndex((l) => /^\s+options:\s*$/.test(l));
    const options: string[] = [];
    for (const l of lines.slice(start + 1)) {
      const m = l.match(/^\s+- ([a-z0-9-]+)\s*$/);
      if (!m) break;
      options.push(m[1]!);
    }
    expect(options).toEqual(listTenants(repoRoot));
  });

  it("varsayılan hedefler plan'daki hedeflerle aynı", () => {
    expect(text).toContain(`default: ${TARGETS.join(",")}`);
  });

  it("araç sürümleri sabit (latest yok)", () => {
    expect(text).toMatch(/SUPABASE_CLI_VERSION: \d+\.\d+\.\d+/);
    expect(text).toMatch(/WRANGLER_VERSION: \d+\.\d+\.\d+/);
    expect(text).not.toMatch(/version: latest|@latest/);
    expect(text).toContain("version: ${{ env.SUPABASE_CLI_VERSION }}");
    expect(text).toContain('"wrangler@$WRANGLER_VERSION"');
  });

  it("varsayılan izin yok; her iş kendi iznini açıkça yazar, hiçbiri yazma izni almaz", () => {
    expect(text).toMatch(/^permissions: \{\}$/m);
    for (const [name, body] of jobs()) {
      expect(
        body.some((l) => /^ {4}permissions:/.test(l)),
        name,
      ).toBe(true);
      expect(body.join("\n"), name).not.toMatch(/: write/);
    }
  });

  it("secret'lar yalnızca environment'lı işlerde; environment yalnızca doğrulanmış tenant'tan", () => {
    const withEnv = new Set<string>();
    for (const [name, body] of jobs()) {
      const env = body.find((l) => /^ {4}environment:/.test(l));
      if (env) {
        withEnv.add(name);
        expect(env.trim()).toBe("environment: tenant-${{ needs.plan.outputs.tenant }}");
      }
      if (!env) expect(body.join("\n"), name).not.toMatch(/secrets\./);
    }
    expect([...withEnv].sort()).toEqual(["db", "deploy", "functions"]);
  });

  it("ifade (${{ }}) betiğin içine yazılmaz; yalnızca anahtar satırlarında (env, if, with…)", () => {
    for (const l of lines.filter((x) => x.includes("${{"))) {
      expect(l, l).toMatch(/^\s*(- )?[A-Za-z_][\w-]*:\s/);
      expect(l, l).not.toMatch(/^\s*(- )?run:/);
    }
  });

  it("site deploy'u veritabanı ve fonksiyon işlerinin başarısına bağlı", () => {
    const j = jobs();
    const build = j.get("build")!.join("\n");
    expect(build).toMatch(/needs: \[plan, db, functions\]/);
    expect(build).toContain("(needs.db.result == 'success' || needs.db.result == 'skipped')");
    expect(build).toContain("(needs.functions.result == 'success' || needs.functions.result == 'skipped')");
    const deploy = j.get("deploy")!.join("\n");
    expect(deploy).toContain("needs.build.result == 'success'");
    expect(deploy).toContain("needs.plan.outputs.dry_run != 'true'");
  });

  it("repository_dispatch yalnızca publish-landing olayını dinler", () => {
    expect(text).toMatch(/repository_dispatch:\n\s+types: \[publish-landing\]/);
  });
});
