// Kartvizit dosyası (#29): her yetkili için build'de `.vcf`. vCard 3.0 (RFC 2426): iOS Kişiler ve
// Android Kişiler ikisi de okur; UTF-8, satır sonu CRLF, 75 baytı aşan satırlar katlanır.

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

/** Metin değerinde ters bölü, virgül, noktalı virgül ve satır sonu kaçışlanır. */
export const escapeText = (v: string) =>
  v
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");

/** "Ayşe Nur Yılmaz" → soyad "Yılmaz", ad "Ayşe Nur" (son kelime soyad). */
export function splitName(fullName: string): { family: string; given: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { family: "", given: parts[0] ?? "" };
  return { family: parts.at(-1)!, given: parts.slice(0, -1).join(" ") };
}

const encoder = new TextEncoder();

/** 75 baytı aşan satırı katlar (devam satırı boşlukla başlar); çok baytlı karakter bölünmez. */
export function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // devam satırında baştaki boşluk da sayılır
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
    // Türkiye'de 5 ile başlayan numaralar cep telefonu
    const type = /^\+905\d{9}$/.test(input.phone) ? "CELL,VOICE" : "WORK,VOICE";
    lines.push(`TEL;TYPE=${type}:${input.phone}`);
  }
  if (input.email) lines.push(`EMAIL;TYPE=INTERNET,WORK:${input.email}`);
  if (input.address) lines.push(`ADR;TYPE=WORK:;;${escapeText(input.address)};;;;`);
  if (input.url) lines.push(`URL:${input.url}`);
  lines.push("END:VCARD");
  return lines.map(fold).join("\r\n") + "\r\n";
}
