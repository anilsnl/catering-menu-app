// Landing phone numbers (#28). The database accepts E.164 only (`^\+[1-9][0-9]{7,14}$`); the admin
// screen converts input to it. A number with a single leading 0, or 10 digits without a country code,
// is treated as Turkish; international numbers are written with `+` or `00`.

/** Country assumed for numbers written without a country code (Turkey). */
const DEFAULT_COUNTRY = "90";
/** A Turkish national number has 10 digits (area/operator code + subscriber). */
const TR_NATIONAL_DIGITS = 10;
const E164 = /^\+[1-9][0-9]{7,14}$/;

/** Converts input to E.164 (`+905321234567`); returns `null` when it cannot. */
export function toE164(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  // Spaces, dashes, dots and parentheses are separators; any other character means it is not a number
  const compact = raw.replace(/[\s().-]/g, "");
  if (!/^\+?[0-9]+$/.test(compact)) return null;

  let digits: string; // with country code, without the plus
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

/** Display format: `+90 532 123 45 67`; other countries are shown as is. */
export function formatPhone(e164: string): string {
  const m = e164.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** WhatsApp chat link: `https://wa.me/<number without plus>?text=<encoded message>`. */
export function whatsappLink(e164: string, message?: string | null): string {
  if (!E164.test(e164)) throw new Error(`E.164 olmayan numara: ${e164}`);
  const text = message?.trim();
  return `https://wa.me/${e164.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
