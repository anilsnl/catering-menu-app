// Business card file (#29): one `.vcf` per contact at build time. vCard 3.0 (RFC 2426) is read by both
// iOS Contacts and Android Contacts; UTF-8, CRLF line endings, lines over 75 bytes are folded.

export type VCardInput = {
  fullName: string;
  title?: string | null;
  org?: string | null;
  /** E.164 */
  phone?: string | null;
  email?: string | null;
  url?: string | null;
  address?: string | null;
};

/** Escapes backslash, comma, semicolon and line breaks in a text value. */
export const escapeText = (v: string) =>
  v
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");

/** "Ayşe Nur Yılmaz" → family "Yılmaz", given "Ayşe Nur" (the last word is the family name). */
export function splitName(fullName: string): { family: string; given: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { family: "", given: parts[0] ?? "" };
  return { family: parts.at(-1)!, given: parts.slice(0, -1).join(" ") };
}

const encoder = new TextEncoder();

/** Folds lines over 75 bytes (continuation lines start with a space); never splits a multibyte character. */
export function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // the leading space of a continuation line counts too
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function vcard(input: VCardInput): string {
  const { family, given } = splitName(input.fullName);
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${escapeText(family)};${escapeText(given)};;;`];
  lines.push(`FN:${escapeText(input.fullName.trim())}`);
  if (input.org) lines.push(`ORG:${escapeText(input.org)}`);
  if (input.title) lines.push(`TITLE:${escapeText(input.title)}`);
  if (input.phone) {
    // Turkish numbers starting with 5 are mobile numbers
    const type = /^\+905\d{9}$/.test(input.phone) ? "CELL,VOICE" : "WORK,VOICE";
    lines.push(`TEL;TYPE=${type}:${input.phone}`);
  }
  if (input.email) lines.push(`EMAIL;TYPE=INTERNET,WORK:${input.email}`);
  if (input.address) lines.push(`ADR;TYPE=WORK:;;${escapeText(input.address)};;;;`);
  if (input.url) lines.push(`URL:${input.url}`);
  lines.push("END:VCARD");
  return lines.map(fold).join("\r\n") + "\r\n";
}
