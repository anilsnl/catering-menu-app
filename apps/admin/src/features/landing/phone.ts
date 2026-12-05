// Landing telefonları (#28). Veritabanı yalnızca E.164 kabul eder (`^\+[1-9][0-9]{7,14}$`);
// admin girilen numarayı buna çevirir. Başında tek 0 olan ya da ülke kodsuz 10 haneli numara
// Türkiye numarası sayılır; yurt dışı numaralar `+` ya da `00` ile yazılır.

/** Ülke kodsuz yazılan numaraların ülkesi (Türkiye). */
const DEFAULT_COUNTRY = "90";
/** Türkiye'de ulusal numara 10 hane (alan kodu / operatör + abone). */
const TR_NATIONAL_DIGITS = 10;
const E164 = /^\+[1-9][0-9]{7,14}$/;

/** Girilen numarayı E.164'e çevirir (`+905321234567`); çevrilemezse `null`. */
export function toE164(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  // Boşluk, tire, nokta ve parantez ayırıcıdır; başka karakter varsa numara değildir
  const compact = raw.replace(/[\s().-]/g, "");
  if (!/^\+?[0-9]+$/.test(compact)) return null;

  let digits: string; // ülke koduyla, artısız
  if (compact.startsWith("+")) digits = compact.slice(1);
  else if (compact.startsWith("00")) digits = compact.slice(2);
  else if (compact.startsWith("0")) digits = DEFAULT_COUNTRY + compact.slice(1);
  else if (compact.length === TR_NATIONAL_DIGITS) digits = DEFAULT_COUNTRY + compact;
  else if (
    compact.startsWith(DEFAULT_COUNTRY) &&
    compact.length === DEFAULT_COUNTRY.length + TR_NATIONAL_DIGITS
  )
    digits = compact;
  else return null;

  if (digits.startsWith(DEFAULT_COUNTRY) && digits.length !== DEFAULT_COUNTRY.length + TR_NATIONAL_DIGITS)
    return null;
  const e164 = `+${digits}`;
  return E164.test(e164) ? e164 : null;
}

/** Ekranda gösterim: `+90 532 123 45 67`; diğer ülkeler olduğu gibi. */
export function formatPhone(e164: string): string {
  const m = e164.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** WhatsApp sohbet bağlantısı: `https://wa.me/<artısız numara>?text=<kodlanmış mesaj>`. */
export function whatsappLink(e164: string, message?: string | null): string {
  if (!E164.test(e164)) throw new Error(`E.164 olmayan numara: ${e164}`);
  const text = message?.trim();
  return `https://wa.me/${e164.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
