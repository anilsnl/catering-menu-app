// İnce RPC istemcisi: yalnızca PostgREST `/rest/v1/rpc/*` çağıran uygulamalar (menü, ADR 0003) için.
// supabase-js'e göre ilk yükte çok daha az JS; oturum, Realtime ve Storage gerekmez.

export class RpcError extends Error {
  constructor(
    readonly kind: "network" | "http",
    readonly status?: number,
  ) {
    super(kind === "network" ? "Ağ hatası" : `HTTP ${status}`);
    this.name = "RpcError";
  }
}

export type Rpc = <T>(
  fn: string,
  args: Record<string, unknown>,
  init?: { signal?: AbortSignal },
) => Promise<T>;

/**
 * @param config tenant.json'daki Supabase adresi ve publishable key. Yeni biçim publishable key
 * JWT değildir; yalnızca `apikey` başlığında gönderilir.
 */
export function createRpc(
  config: { url: string; anonKey: string },
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Rpc {
  const base = `${config.url.replace(/\/+$/, "")}/rest/v1/rpc/`;
  return async <T>(fn: string, args: Record<string, unknown>, init: { signal?: AbortSignal } = {}) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(fn)) throw new Error(`Geçersiz fonksiyon adı: ${fn}`);
    let res: Response;
    try {
      res = await fetchImpl(base + fn, {
        method: "POST",
        headers: { apikey: config.anonKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(args),
        signal: init.signal,
        credentials: "omit",
      });
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      throw new RpcError("network");
    }
    if (!res.ok) throw new RpcError("http", res.status);
    return (await res.json()) as T;
  };
}
