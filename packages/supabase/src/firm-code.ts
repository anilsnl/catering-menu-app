// Firma kodu (#77): QR okutamayan cihazlar için 6 haneli Crockford base32 kod. Afişte `7Q4-X9M`.
// Sunucu kaynaktır (supabase/migrations/20261205043243_firm_short_code.sql); buradaki normalize aynı
// kuralı uygular ki biçimsiz girdi sunucuya hiç gitmesin. Uyum firm-code.test.ts'te denetlenir.

/** 0-9 ve I, L, O, U dışındaki harfler: 0/O ve 1/I/L karışmaz. */
export const FIRM_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const FIRM_CODE_LENGTH = 6;

const VALID = /^[0-9A-HJKMNP-TV-Z]{6}$/;

/** Büyük harf; Türkçe ı/İ de I sayılır. Harf ve rakam dışı her şey atılır. */
const clean = (input: string) =>
  input
    .replace(/[ıİ]/g, "I")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");

/**
 * Girdiyi saklanan biçime çevirir: büyük harf, tiresiz; O → 0, I/L → 1. Geçersizse `null`.
 * Sunucudaki `app.normalize_firm_code` ile aynı.
 */
export function normalizeFirmCode(input: string | null | undefined): string | null {
  const c = clean(input ?? "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return VALID.test(c) ? c : null;
}

/** Ekran ve afiş biçimi: `7Q4-X9M`. */
export function formatFirmCode(code: string): string {
  const c = clean(code);
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
}

/** Yazarken: büyük harf, en fazla 6 hane, 3 haneden sonra otomatik tire. Karışan harfler gönderimde eşlenir. */
export function formatFirmCodeInput(raw: string): string {
  return formatFirmCode(clean(raw).slice(0, FIRM_CODE_LENGTH));
}

/** `/k/<kod>` adres parçasından kod; bozuk ya da geçersizse `null`. */
export function firmCodeFromPath(segment: string | undefined): string | null {
  if (!segment) return null;
  try {
    return normalizeFirmCode(decodeURIComponent(segment));
  } catch {
    return null;
  }
}

/**
 * Rastgele kod (sunucu kendi kodunu üretir; bu, test ve önizleme verisi için). 256, 32'nin katı olduğundan
 * bayt % 32 eşit dağılır.
 */
export function randomFirmCode(
  fill: (a: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (a) => crypto.getRandomValues(a),
): string {
  const bytes = fill(new Uint8Array(FIRM_CODE_LENGTH));
  return Array.from(bytes, (b) => FIRM_CODE_ALPHABET[b % 32]).join("");
}
