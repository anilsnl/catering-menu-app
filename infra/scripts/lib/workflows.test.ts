// Supply-chain and secret-handling rules that every workflow in .github/workflows must follow (#146).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoRoot } from "./tenant.ts";
import { parseJobs, parseSteps, readWorkflows, stepAction } from "./workflow-file.ts";

const repoRoot = findRepoRoot(import.meta.dirname);
const workflows = readWorkflows(repoRoot);

/** A job that can read a secret or the GITHUB_TOKEN. */
const holdsSecrets = (body: string[]) => body.some((l) => /\$\{\{\s*(secrets\.|github\.token)/.test(l));

describe("workflow file reader", () => {
  it("finds the repository's workflows and their jobs and steps", () => {
    expect(workflows.map((w) => w.name)).toEqual(
      expect.arrayContaining(["backup.yml", "ci.yml", "deploy-tenant.yml"]),
    );
    for (const { name, lines } of workflows) {
      const jobs = parseJobs(lines);
      expect(jobs.size, name).toBeGreaterThan(0);
      for (const [id, body] of jobs) expect(parseSteps(body).length, `${name} › ${id}`).toBeGreaterThan(0);
    }
  });
});

describe.each(workflows)("$name", ({ text, lines }) => {
  const jobs = parseJobs(lines);

  it("declares workflow-level permissions, and every job declares its own", () => {
    expect(text).toMatch(/^permissions:/m);
    for (const [id, body] of jobs)
      expect(
        body.some((l) => /^ {4}permissions:/.test(l)),
        id,
      ).toBe(true);
  });

  it("pins every action to a full commit SHA with the release it stands for", () => {
    for (const l of lines.filter((x) => /^\s+(- )?uses:/.test(x))) {
      expect(l).toMatch(/uses: [\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });

  it("checks out without persisting the GITHUB_TOKEN in .git/config", () => {
    for (const [id, body] of jobs) {
      for (const step of parseSteps(body).filter((s) => stepAction(s)?.startsWith("actions/checkout@"))) {
        expect(step.join("\n"), id).toMatch(/^\s+persist-credentials: false$/m);
      }
    }
  });

  it("restores no shared cache in a job that can read secrets", () => {
    for (const [id, body] of jobs) {
      if (!holdsSecrets(body)) continue;
      for (const step of parseSteps(body)) {
        expect(stepAction(step) ?? "", id).not.toMatch(/^actions\/cache(\/restore)?@/);
        expect(step.join("\n"), id).not.toMatch(/^\s+cache(-dependency-path)?:/m);
      }
    }
  });

  it("hands secrets to steps only through env", () => {
    for (const l of lines.filter((x) => x.includes("secrets."))) {
      expect(l.trim()).toMatch(/^[A-Z][A-Z0-9_]*: \$\{\{ secrets\.[A-Z0-9_]+ \}\}$/);
    }
  });
});

describe("backup.yml", () => {
  const backup = workflows.find((w) => w.name === "backup.yml")!;

  it("keeps the database password off the command line and masks it", () => {
    const dumps = backup.lines.filter((l) => l.includes("supabase db dump"));
    expect(dumps.length).toBeGreaterThan(0);
    // DB_URL holds the secret connection string with its password; the dumps get a URL without it.
    for (const l of dumps) expect(l).not.toContain("$DB_URL");
    expect(backup.text).toContain('echo "::add-mask::$PGPASSWORD"');
  });
});

describe("dependabot.yml", () => {
  it("keeps the pinned actions up to date", () => {
    const file = join(repoRoot, ".github/dependabot.yml");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toMatch(/package-ecosystem: "?github-actions"?/);
  });
});
