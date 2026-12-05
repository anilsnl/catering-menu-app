/**
 * Line-based reader for the repository's GitHub Actions workflows. The toolchain has no YAML parser, and the
 * workflows follow one layout (two-space indentation, jobs at 2, job keys at 4, steps at 6), so lines are enough
 * for the consistency tests. Full validation is actionlint's job.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type WorkflowFile = { name: string; text: string; lines: string[] };

export function readWorkflows(repoRoot: string): WorkflowFile[] {
  const dir = join(repoRoot, ".github/workflows");
  return readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .map((name) => {
      const text = readFileSync(join(dir, name), "utf8");
      return { name, text, lines: text.split("\n") };
    });
}

/** The jobs under `jobs:`, by id, each with the lines of its body. */
export function parseJobs(lines: string[]): Map<string, string[]> {
  const jobs = new Map<string, string[]>();
  let current: string | undefined;
  let inJobs = false;
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (inJobs && /^\S/.test(line)) inJobs = false;
    if (!inJobs) continue;
    const id = line.match(/^ {2}([A-Za-z_][\w-]*):\s*$/);
    if (id) jobs.set((current = id[1]!), []);
    else if (current) jobs.get(current)!.push(line);
  }
  return jobs;
}

/** The steps of one job body, each as its lines (the first one starts with `- `). */
export function parseSteps(jobBody: string[]): string[][] {
  const steps: string[][] = [];
  let inSteps = false;
  for (const line of jobBody) {
    if (/^ {4}steps:\s*$/.test(line)) {
      inSteps = true;
      continue;
    }
    if (inSteps && /^ {0,4}\S/.test(line)) inSteps = false;
    if (!inSteps) continue;
    if (/^ {6}- /.test(line)) steps.push([line]);
    else steps.at(-1)?.push(line);
  }
  return steps;
}

/** The action a step runs (`owner/repo@ref`), if it has a `uses:` key. */
export function stepAction(step: string[]): string | undefined {
  for (const line of step) {
    const m = line.match(/^ {6}(?:- | {2})uses: (\S+)/);
    if (m) return m[1];
  }
  return undefined;
}
