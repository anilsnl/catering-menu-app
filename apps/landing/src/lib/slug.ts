// Plain path segment for file names: "Ayşe Yılmaz" → "ayse-yilmaz".
// NFKD splits accented letters into a base letter and a combining mark ("ş" → "s", "İ" → "I"), and the
// marks are dropped. The dotless i (U+0131) has no decomposition, so it is mapped explicitly.
const DOTLESS_I = /\u0131/g;
const COMBINING_MARKS = /[\u0300-\u036f]/g;

export function slugify(text: string): string {
  const s = text
    .replace(DOTLESS_I, "i")
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // The fallback is part of a user-facing URL path, so it stays Turkish ("person")
  return s || "kisi";
}

/** `-2`, `-3`… for repeated names */
export function uniqueSlugs(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const base = slugify(n);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  });
}
