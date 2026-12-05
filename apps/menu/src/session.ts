// The employee session and the QR token kept on the device (ADR 0003, #20).
import type { SafeStorage } from "@cma/config/storage";

export type StoredSession = {
  token: string;
  expiresAt: string;
  firstName: string;
  firm: { name: string; slug: string; logo_path: string | null };
};

/** A store that never throws: `safeStorage` from `@cma/config/storage` (blocked storage falls back to memory, #166). */
type KV = Pick<SafeStorage, "getItem" | "setItem" | "removeItem">;

const sessionKey = (slug: string) => `cma.session.${slug}`;
const qrKey = (slug: string) => `cma.qr.${slug}`;

/**
 * @param local Used with "remember me" on (persistent). @param tab Used with it off (dropped when the tab closes).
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
      /* a corrupt entry is deleted below */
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
    /** The QR token is not a secret (all of the firm's employees know it); renewing it invalidates the old one. */
    saveQr: (slug: string, qr: string) => local.setItem(qrKey(slug), qr),
    qr: (slug: string) => local.getItem(qrKey(slug)),
  };
}

/** Takes the `?q=<qr>` parameter and returns the query without it, so the token does not stay in the address bar. */
export function takeQrFromUrl(search: string): { qr: string | null; rest: string } {
  const params = new URLSearchParams(search);
  const qr = params.get("q") || null;
  params.delete("q");
  const rest = params.toString();
  return { qr, rest: rest ? `?${rest}` : "" };
}

/** Lock countdown: `m:ss`. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
