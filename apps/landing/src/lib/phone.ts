// Telefon bağlantıları (#29). Numaralar veritabanında E.164 (`+905321234567`); admin normalize eder (#28).

/** Ekranda: `+90 532 123 45 67`; diğer ülkeler olduğu gibi. */
export function formatPhone(e164: string): string {
  const m = e164.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** `tel:+905321234567` */
export const telHref = (e164: string) => `tel:${e164}`;

/** WhatsApp sohbeti: `https://wa.me/<artısız numara>?text=<kodlanmış mesaj>`. */
export function whatsappHref(e164: string, message?: string | null): string {
  const text = message?.trim();
  return `https://wa.me/${e164.replace(/^\+/, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
