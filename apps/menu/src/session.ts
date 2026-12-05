// Çalışan oturumu ve QR token'ının cihazda saklanması (ADR 0003, #20).

export type StoredSession = {
  token: string;
  expiresAt: string;
  firstName: string;
  firm: { name: string; slug: string; logo_path: string | null };
};

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const sessionKey = (slug: string) => `cma.session.${slug}`;
const qrKey = (slug: string) => `cma.qr.${slug}`;

/**
 * @param local "Beni hatırla" açıkken (kalıcı). @param tab Kapalıyken (sekme kapanınca düşer).
 */
export function createSessionStore({
  local,
  tab,
  now = () => new Date(),
}: {
  local: KV;
  tab: KV;
  now?: () => Date;
}) {
  const read = (s: KV, slug: string): StoredSession | null => {
    const raw = s.getItem(sessionKey(slug));
    if (!raw) return null;
    try {
      const v = JSON.parse(raw) as StoredSession;
      if (typeof v.token === "string" && new Date(v.expiresAt) > now()) return v;
    } catch {
      /* bozuk kayıt aşağıda silinir */
    }
    s.removeItem(sessionKey(slug));
    return null;
  };
  return {
    save(slug: string, session: StoredSession, remember: boolean) {
      (remember ? tab : local).removeItem(sessionKey(slug));
      (remember ? local : tab).setItem(sessionKey(slug), JSON.stringify(session));
    },
    load: (slug: string) => read(tab, slug) ?? read(local, slug),
    clear(slug: string) {
      local.removeItem(sessionKey(slug));
      tab.removeItem(sessionKey(slug));
    },
    /** QR token gizli değildir (firmanın tüm çalışanları bilir); yenilenince eskisi geçersizleşir. */
    saveQr: (slug: string, qr: string) => local.setItem(qrKey(slug), qr),
    qr: (slug: string) => local.getItem(qrKey(slug)),
  };
}

/** `?q=<qr>` parametresini alır; adres çubuğunda kalmaması için parametresiz sorguyu da döner. */
export function takeQrFromUrl(search: string): { qr: string | null; rest: string } {
  const params = new URLSearchParams(search);
  const qr = params.get("q") || null;
  params.delete("q");
  const rest = params.toString();
  return { qr, rest: rest ? `?${rest}` : "" };
}

/** Kilit geri sayımı: `m:ss`. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
