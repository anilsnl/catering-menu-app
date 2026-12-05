/**
 * Language gate (#107): everything code-related is English. Turkish is allowed only as product content
 * (i18n dictionaries, tenant data, immutable raw sources) and inside string literals in code (UI text that
 * e2e tests assert on, test fixtures that exercise Turkish normalization).
 *
 * This is a safety net, not a full linter: it only sees Turkish-specific letters, so Turkish words written
 * with ASCII letters slip through. The engineering review panel is the real gate (docs/quality-gates.md).
 */

// Turkish-specific letters (c/g/s with marks, dotless i, dotted capital I, o/u umlaut), escaped so this
// file passes its own check.
const TURKISH_LETTERS = /[\u00e7\u011f\u0131\u00f6\u015f\u00fc\u00c7\u011e\u0130\u00d6\u015e\u00dc]/;

/** A line containing this marker is skipped (e.g. fixtures in this tool's own tests). */
export const ALLOW_MARKER = "language-check: allow";

const PRODUCT_CONTENT_PATHS = [
  /(^|\/)tr\.json$/,
  /\.tr\.json$/,
  /^tenants\//,
  /^knowledge\/raw\//,
  /^supabase\/templates\//, // e-mails sent to Turkish-speaking users
];

const CODE_EXTENSIONS = /\.(ts|tsx|js|mjs|cjs|jsx|astro|sql|css|yml|yaml|sh|html)$/;
const DOC_EXTENSIONS = /\.(md|mdx)$/;
const HASH_COMMENT_EXTENSIONS = /\.(yml|yaml|sh)$/;

export type LanguageViolation = "comment" | "test-title" | "identifier" | "prose";

export type AddedLine = { file: string; line: number; text: string };

export function isProductContentPath(path: string): boolean {
  return PRODUCT_CONTENT_PATHS.some((pattern) => pattern.test(path));
}

/** Removes single-line string literals ("…", '…', `…`) so only code and comments remain. */
function stripStringLiterals(code: string): string {
  return code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""');
}

function commentStart(code: string, file: string): number {
  const markers = ["//", "/*"];
  if (file.endsWith(".sql")) markers.push("--");
  if (HASH_COMMENT_EXTENSIONS.test(file)) markers.push("#");
  const trimmed = code.trimStart();
  if (trimmed.startsWith("*")) return code.length - trimmed.length;
  const positions = markers.map((m) => code.indexOf(m)).filter((i) => i >= 0);
  return positions.length ? Math.min(...positions) : -1;
}

const TEST_TITLE = /\b(?:test|it|describe)(?:\.\w+)*\(\s*(["'`])((?:\\.|(?!\1).)*)\1/;

/** Why an added line breaks the language rule, or `null` if it is fine. */
export function classifyAddedLine(file: string, text: string): LanguageViolation | null {
  if (!TURKISH_LETTERS.test(text) || text.includes(ALLOW_MARKER)) return null;

  if (DOC_EXTENSIONS.test(file)) {
    const prose = text.replace(/`[^`]*`/g, "").replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, "");
    return TURKISH_LETTERS.test(prose) ? "prose" : null;
  }

  if (!CODE_EXTENSIONS.test(file)) return null;

  const title = TEST_TITLE.exec(text);
  if (title && TURKISH_LETTERS.test(title[2] ?? "")) return "test-title";

  const code = stripStringLiterals(text);
  if (!TURKISH_LETTERS.test(code)) return null;
  const start = commentStart(code, file);
  if (start >= 0 && TURKISH_LETTERS.test(code.slice(start))) return "comment";
  return "identifier";
}

/** Added lines from a `git diff --unified=0` output, with their line numbers in the new file. */
export function parseAddedLines(diff: string): AddedLine[] {
  const added: AddedLine[] = [];
  let file: string | null = null;
  let next = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("+++ ")) {
      const target = raw.slice(4);
      file = target === "/dev/null" ? null : target.replace(/^b\//, "");
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      next = Number(hunk[1]);
      continue;
    }
    if (file && raw.startsWith("+")) {
      added.push({ file, line: next, text: raw.slice(1) });
      next += 1;
    }
  }
  return added;
}

export type Finding = AddedLine & { violation: LanguageViolation };

export function findViolations(lines: readonly AddedLine[]): Finding[] {
  return lines.flatMap((l) => {
    if (isProductContentPath(l.file)) return [];
    const violation = classifyAddedLine(l.file, l.text);
    return violation ? [{ ...l, violation }] : [];
  });
}
