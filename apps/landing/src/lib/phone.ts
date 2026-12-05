// Phone links (#29). Numbers are stored as E.164 (`+905321234567`); the admin screen normalizes them (#28).

/** Display format: `+90 532 123 45 67`; other countries as is. */
export function formatPhone(e164: string): string {
  const m = e164.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** `tel:+905321234567` */
export const telHref = (e164: string) => `tel:${e164}`;

/** WhatsApp chat: `https://wa.me/<number without plus>?text=<encoded message>`. */
export function whatsappHref(e164: string, message?: string | null): string {
  const text = message?.trim();
  return `https://wa.me/${e164.replace(/^\+/, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
