// Landing content (#29): at build time it comes only from the `landing_content()` RPC (publishable
// key). The RPC returns only the snapshot taken by "Publish"; drafts never reach the build
// (migration `landing_published_snapshot`).
//
// Source selection (environment variables):
//   LANDING_CONTENT_FILE=<path>  this JSON, without calling Supabase (test fixture, local development)
//   LANDING_CONTENT=empty        empty content, without calling Supabase
//   LANDING_CONTENT=live         Supabase; the build fails when it is unreachable
//   (unset)                      Supabase; when unreachable, a warning and empty content (CI, offline).
//                                Behaves like `live` in the tenant deploy workflow (`deploy-tenant.yml`)
//                                so a transient error cannot overwrite the live site with empty content.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRpc, type ImageBucket } from "./supabase.ts";

export type I18n = Record<string, string>;

export type LandingSettings = {
  slogan_i18n: I18n;
  whatsapp_phone: string | null;
  whatsapp_message_i18n: I18n;
  address: string | null;
  map_url: string | null;
  opening_hours_i18n: I18n;
};
export type Slide = { image_path: string; title_i18n: I18n; subtitle_i18n: I18n };
export type Featured = {
  image_path: string | null;
  image_bucket: ImageBucket | null;
  title_i18n: I18n;
  subtitle_i18n: I18n;
  tags: string[];
};
export type Contact = {
  full_name: string;
  title_i18n: I18n;
  phone: string | null;
  email: string | null;
  show_whatsapp: boolean;
};
export type Client = { name: string; logo_path: string };

export type LandingContent = {
  published_at: string | null;
  settings: LandingSettings;
  slides: Slide[];
  featured: Featured[];
  contacts: Contact[];
  clients: Client[];
};

const E164 = /^\+[1-9][0-9]{7,14}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Same rule as `@cma/supabase/images › imageUrl`: the key is a folder name. */
const IMAGE_KEY = /^[A-Za-z0-9_/-]+$/;
const BUCKETS: readonly ImageBucket[] = ["landing", "dishes"];

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const i18n = (v: unknown): I18n =>
  Object.fromEntries(
    Object.entries(obj(v)).flatMap(([k, x]) => (typeof x === "string" && x.trim() ? [[k, x.trim()]] : [])),
  );
const imageKey = (v: unknown): string | null => {
  const k = str(v);
  return k && IMAGE_KEY.test(k) && !k.includes("..") ? k : null;
};
const https = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  try {
    return new URL(s).protocol === "https:" ? s : null;
  } catch {
    return null;
  }
};
const phone = (v: unknown) => {
  const s = str(v);
  return s && E164.test(s) ? s : null;
};

export const emptyContent = (): LandingContent => ({
  published_at: null,
  settings: {
    slogan_i18n: {},
    whatsapp_phone: null,
    whatsapp_message_i18n: {},
    address: null,
    map_url: null,
    opening_hours_i18n: {},
  },
  slides: [],
  featured: [],
  contacts: [],
  clients: [],
});

/**
 * Reads the RPC response defensively: malformed or unsafe values (non-https map link, non-E.164
 * phone, invalid image key) never reach the page; missing fields count as empty.
 */
export function parseContent(raw: unknown): LandingContent {
  const r = obj(raw);
  const s = obj(r.settings);
  return {
    published_at: str(r.published_at),
    settings: {
      slogan_i18n: i18n(s.slogan_i18n),
      whatsapp_phone: phone(s.whatsapp_phone),
      whatsapp_message_i18n: i18n(s.whatsapp_message_i18n),
      address: str(s.address),
      map_url: https(s.map_url),
      opening_hours_i18n: i18n(s.opening_hours_i18n),
    },
    slides: arr(r.slides).flatMap((x) => {
      const o = obj(x);
      const key = imageKey(o.image_path);
      return key
        ? [{ image_path: key, title_i18n: i18n(o.title_i18n), subtitle_i18n: i18n(o.subtitle_i18n) }]
        : [];
    }),
    featured: arr(r.featured).flatMap((x) => {
      const o = obj(x);
      const key = imageKey(o.image_path);
      const bucket = BUCKETS.find((b) => b === o.image_bucket) ?? null;
      const title = i18n(o.title_i18n);
      if (!Object.keys(title).length && !key) return [];
      return [
        {
          image_path: key && bucket ? key : null,
          image_bucket: key && bucket ? bucket : null,
          title_i18n: title,
          subtitle_i18n: i18n(o.subtitle_i18n),
          tags: arr(o.tags).filter((t): t is string => typeof t === "string"),
        },
      ];
    }),
    contacts: arr(r.contacts).flatMap((x) => {
      const o = obj(x);
      const name = str(o.full_name);
      if (!name) return [];
      const tel = phone(o.phone);
      const email = str(o.email);
      return [
        {
          full_name: name,
          title_i18n: i18n(o.title_i18n),
          phone: tel,
          email: email && EMAIL.test(email) ? email : null,
          show_whatsapp: o.show_whatsapp === true && tel !== null,
        },
      ];
    }),
    clients: arr(r.clients).flatMap((x) => {
      const o = obj(x);
      const name = str(o.name);
      const logo = imageKey(o.logo_path);
      return name && logo ? [{ name, logo_path: logo }] : [];
    }),
  };
}

export type ContentSource =
  { kind: "file"; path: string } | { kind: "empty" } | { kind: "supabase"; required: boolean };

type Env = Record<string, string | undefined>;

/** Content source from the environment (see the table at the top of this file). */
export function contentSource(env: Env): ContentSource {
  const file = env.LANDING_CONTENT_FILE?.trim();
  if (file) return { kind: "file", path: file };
  const mode = env.LANDING_CONTENT?.trim().toLowerCase();
  if (mode === "empty") return { kind: "empty" };
  if (mode === "live") return { kind: "supabase", required: true };
  if (mode) throw new Error(`LANDING_CONTENT must be "live" or "empty": ${mode}`);
  const deploy = /\/deploy-tenant\.ya?ml@/.test(env.GITHUB_WORKFLOW_REF ?? "");
  return { kind: "supabase", required: deploy };
}

export type LoadOptions = {
  env?: Env;
  supabase: { url: string; anonKey: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  warn?: (message: string) => void;
  cwd?: string;
};

/** Reads content from the selected source. Errors fail the build only in `live` (or deploy) mode. */
export async function loadContent(options: LoadOptions): Promise<LandingContent> {
  const source = contentSource(options.env ?? process.env);
  const warn = options.warn ?? ((m: string) => console.warn(m));
  if (source.kind === "empty") return emptyContent();
  if (source.kind === "file") {
    const path = resolve(options.cwd ?? process.cwd(), source.path);
    return parseContent(JSON.parse(readFileSync(path, "utf8")) as unknown);
  }
  const rpc = createRpc(options.supabase, options.fetchImpl);
  try {
    const raw = await rpc<unknown>(
      "landing_content",
      {},
      {
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      },
    );
    return parseContent(raw);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    if (source.required)
      throw new Error(`[landing] could not read landing_content(): ${reason}`, { cause: e });
    warn(
      `[landing] Supabase is unreachable (${reason}); building the site with empty content. ` +
        "Use LANDING_CONTENT=live for release builds and LANDING_CONTENT_FILE for a local fixture.",
    );
    return emptyContent();
  }
}
