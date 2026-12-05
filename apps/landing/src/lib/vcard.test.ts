import { describe, expect, it } from "vitest";
import { escapeText, fold, splitName, vcard } from "./vcard.ts";

const unfold = (s: string) => s.replace(/\r\n /g, "");
const fields = (s: string) => unfold(s).split("\r\n").filter(Boolean);

describe("vCard", () => {
  it("writes the fields iOS and Android read: N, FN, ORG, TITLE, TEL, EMAIL, ADR, URL", () => {
    const card = vcard({
      fullName: "Ayşe Nur Yılmaz",
      title: "Genel Müdür",
      org: "Aroma Yemek",
      phone: "+905321234567",
      email: "ayse@aromayemek.com",
      url: "https://aromayemek.com/",
      address: "Merkez Mah. Örnek Sk. No 1; Kağıthane, İstanbul",
    });
    expect(fields(card)).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Yılmaz;Ayşe Nur;;;",
      "FN:Ayşe Nur Yılmaz",
      "ORG:Aroma Yemek",
      "TITLE:Genel Müdür",
      "TEL;TYPE=CELL,VOICE:+905321234567",
      "EMAIL;TYPE=INTERNET,WORK:ayse@aromayemek.com",
      "ADR;TYPE=WORK:;;Merkez Mah. Örnek Sk. No 1\\; Kağıthane\\, İstanbul;;;;",
      "URL:https://aromayemek.com/",
      "END:VCARD",
    ]);
  });

  it("uses CRLF line endings and ends with CRLF", () => {
    const card = vcard({ fullName: "Ali" });
    expect(card).toBe("BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ali;;;\r\nFN:Ali\r\nEND:VCARD\r\n");
  });

  it("types a landline as a work phone and omits empty fields", () => {
    expect(fields(vcard({ fullName: "Ali Kaya", phone: "+902125550102" }))).toContain(
      "TEL;TYPE=WORK,VOICE:+902125550102",
    );
    expect(vcard({ fullName: "Ali Kaya", title: "", email: null })).not.toMatch(/TITLE|EMAIL/);
  });

  it("treats the last word of the name as the family name", () => {
    expect(splitName("  Mehmet   Ali  Demir ")).toEqual({ family: "Demir", given: "Mehmet Ali" });
    expect(splitName("Cem")).toEqual({ family: "", given: "Cem" });
  });

  it("escapes backslash, comma, semicolon and line breaks", () => {
    expect(escapeText("a\\b,c;d\ne")).toBe("a\\\\b\\,c\\;d\\ne");
  });

  it("folds lines over 75 bytes without splitting multibyte characters", () => {
    const long = `TITLE:${"Şefin özel tabağı ".repeat(8)}`;
    const folded = fold(long);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    expect(unfold(folded)).toBe(long);
  });
});
