/**
 * `pnpm check:language [--base <ref> | --all] [-- <path>...]`: fails when lines added since `<ref>` (default
 * `origin/main`) put Turkish into code comments, identifiers, test titles or technical docs. `--all` checks every
 * tracked line (used by the translation sweep); paths limit the check. See `../language.ts`.
 * Untracked files are checked too, so it works before committing.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findRepoRoot } from "../index.ts";
import { findViolations, parseAddedLines, type AddedLine } from "../language.ts";

const repoRoot = findRepoRoot(process.cwd());
// Git's well-known empty tree: diffing against it reports every tracked line as added.
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const args = process.argv.slice(2);
const separator = args.indexOf("--");
const paths = separator >= 0 ? args.slice(separator + 1) : ["."];
const options = separator >= 0 ? args.slice(0, separator) : args;
const baseFlag = options.indexOf("--base");
const base = options.includes("--all")
  ? EMPTY_TREE
  : baseFlag >= 0
    ? options[baseFlag + 1]
    : (process.env.CHECK_LANGUAGE_BASE ?? "origin/main");
if (!base) {
  console.error("Usage: check-language [--base <git ref> | --all] [-- <path>...]");
  process.exit(2);
}

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const tracked = parseAddedLines(
  git("diff", "--unified=0", "--no-color", "--no-ext-diff", base, "--", ...paths),
);
const untracked: AddedLine[] = git("ls-files", "--others", "--exclude-standard", "--", ...paths)
  .split("\n")
  .filter(Boolean)
  .flatMap((file) =>
    readFileSync(join(repoRoot, file), "utf8")
      .split("\n")
      .map((text, i) => ({ file, line: i + 1, text })),
  );

const findings = findViolations([...tracked, ...untracked]);
for (const f of findings) console.error(`✗ ${f.file}:${f.line} [${f.violation}] ${f.text.trim()}`);
console.log(
  findings.length
    ? `${findings.length} line(s) break the English-only rule (docs/quality-gates.md › Language).`
    : `✓ No Turkish in code, comments, test titles or technical docs ${base === EMPTY_TREE ? "in the checked paths" : `added since ${base}`}.`,
);
process.exit(findings.length ? 1 : 0);
