// İnce REST istemcisi: Cloudflare ve Supabase Management API çağrıları buradan geçer.
// - Token yalnızca `Authorization` başlığında gider; logger'a secret olarak kaydedilir.
// - `readOnly` (dry-run) açıkken GET dışındaki her istek gönderilmeden reddedilir.
// - Hata mesajları logger'ın maskesinden geçer; yanıt gövdesi kısaltılır.
// Testlerde `fetch` taklit edilir (bkz. testing/).

import type { Logger } from "./log.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class ApiError extends Error {
  readonly status: number;
  /** Cloudflare hata kodları (ör. 10000 = yetki yok). */
  readonly codes: number[];
  readonly method: string;
  readonly path: string;
  constructor(message: string, init: { status: number; codes?: number[]; method: string; path: string }) {
    super(message);
    this.name = "ApiError";
    this.status = init.status;
    this.codes = init.codes ?? [];
    this.method = init.method;
    this.path = init.path;
  }
  /** Token'ın bu işlem için yetkisi yok. */
  get forbidden(): boolean {
    return this.status === 403 || this.codes.includes(10000) || this.codes.includes(9109);
  }
}

export class DryRunViolation extends Error {
  constructor(method: string, path: string) {
    super(`Dry run: ${method} ${path} gönderilmedi (yalnızca okuma)`);
    this.name = "DryRunViolation";
  }
}

export type ClientOptions = {
  baseUrl: string;
  token: string;
  log: Logger;
  fetch?: FetchLike;
  readOnly?: boolean;
  headers?: Record<string, string>;
  /** `Authorization: Bearer <token>` gönderilsin mi (varsayılan evet). Supabase `sb_secret_` anahtarı yalnızca `apikey` başlığında gider. */
  bearer?: boolean;
};

export type RawResponse = { status: number; body: unknown };

export type Client = {
  /** Ham istek: durum kodu ne olursa olsun döner (yalnızca ağ hatasında fırlatır). */
  raw(method: string, path: string, body?: unknown): Promise<RawResponse>;
  readonly readOnly: boolean;
};

const MAX_BODY_IN_ERROR = 400;

export function createClient(opts: ClientOptions): Client {
  const { baseUrl, token, log, readOnly = false, bearer = true } = opts;
  const doFetch = opts.fetch ?? ((url, init) => fetch(url, init));
  log.secret(token);

  return {
    readOnly,
    async raw(method, path, body) {
      if (readOnly && method !== "GET") throw new DryRunViolation(method, path);
      const res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(bearer ? { Authorization: `Bearer ${token}` } : {}),
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...opts.headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = text;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          // JSON değilse metin olarak kalır
        }
      } else parsed = null;
      return { status: res.status, body: parsed };
    },
  };
}

/** Hata mesajı için gövdenin kısa ve maskelenmiş özeti. */
export function describeBody(log: Logger, body: unknown): string {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const short = text.length > MAX_BODY_IN_ERROR ? `${text.slice(0, MAX_BODY_IN_ERROR)}…` : text;
  return log.redact(short);
}

// ---------------------------------------------------------------------------
// Cloudflare: { success, errors: [{ code, message }], result } zarfı
// ---------------------------------------------------------------------------

type CfEnvelope<T> = {
  success?: boolean;
  errors?: { code: number; message: string }[];
  result?: T;
};

export type CloudflareApi = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  /** 404'te `undefined` döner (kaynak yok). */
  find<T>(path: string): Promise<T | undefined>;
  readonly readOnly: boolean;
};

export function cloudflareApi(client: Client, log: Logger): CloudflareApi {
  const call = async <T>(
    method: string,
    path: string,
    body?: unknown,
    allow404 = false,
  ): Promise<T | undefined> => {
    const { status, body: raw } = await client.raw(method, path, body);
    const env = (raw ?? {}) as CfEnvelope<T>;
    if (allow404 && status === 404) return undefined;
    if (status >= 200 && status < 300 && env.success !== false) return env.result as T;
    const codes = (env.errors ?? []).map((e) => e.code);
    const detail = env.errors?.length
      ? env.errors.map((e) => `${e.code} ${e.message}`).join("; ")
      : describeBody(log, raw);
    throw new ApiError(log.redact(`Cloudflare ${method} ${path} → ${status}: ${detail}`), {
      status,
      codes,
      method,
      path,
    });
  };
  return {
    readOnly: client.readOnly,
    get: async <T>(p: string) => (await call<T>("GET", p)) as T,
    post: async <T>(p: string, b: unknown) => (await call<T>("POST", p, b)) as T,
    patch: async <T>(p: string, b: unknown) => (await call<T>("PATCH", p, b)) as T,
    find: <T>(p: string) => call<T>("GET", p, undefined, true),
  };
}

// ---------------------------------------------------------------------------
// Supabase Management API ve proje API'leri: düz JSON
// ---------------------------------------------------------------------------

export type JsonApi = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  del<T>(path: string): Promise<T>;
  raw(method: string, path: string, body?: unknown): Promise<RawResponse>;
  readonly readOnly: boolean;
};

export function jsonApi(client: Client, log: Logger, label: string): JsonApi {
  const call = async <T>(method: string, path: string, body?: unknown) => {
    const { status, body: raw } = await client.raw(method, path, body);
    if (status >= 200 && status < 300) return raw as T;
    throw new ApiError(log.redact(`${label} ${method} ${path} → ${status}: ${describeBody(log, raw)}`), {
      status,
      method,
      path,
    });
  };
  return {
    readOnly: client.readOnly,
    get: (p) => call("GET", p),
    post: (p, b) => call("POST", p, b),
    patch: (p, b) => call("PATCH", p, b),
    del: (p) => call("DELETE", p),
    raw: (m, p, b) => client.raw(m, p, b),
  };
}
