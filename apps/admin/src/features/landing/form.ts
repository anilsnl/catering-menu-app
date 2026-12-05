// Pure logic of the landing content screen (#28): forms, validation, changed-columns-only patches,
// ordering and interpreting the "Publish" response. Data access lives in `api.ts`.
import { formatPhone, toE164 } from "./phone.ts";

/** A `*_i18n` jsonb value: locale → text. */
export type I18n = Record<string, string>;

export type Settings = {
  slogan_i18n: I18n;
  whatsapp_phone: string | null;
  whatsapp_message_i18n: I18n;
  address: string | null;
  map_url: string | null;
  opening_hours_i18n: I18n;
  show_client_logos: boolean;
};

export type Slide = { id: string; image_path: string; title_i18n: I18n; subtitle_i18n: I18n; sort: number };

export type Featured = {
  id: string;
  dish_id: string | null;
  image_path: string | null;
  title_i18n: I18n;
  subtitle_i18n: I18n;
  sort: number;
  /** The dish itself when picked from the library (name and image fall back to it). */
  dish: { name_i18n: I18n; image_path: string | null; is_active: boolean } | null;
};

export type Contact = {
  id: string;
  full_name: string;
  title_i18n: I18n;
  phone: string | null;
  email: string | null;
  show_whatsapp: boolean;
  sort: number;
};

export type Status = {
  last_published_at: string | null;
  content_changed_at: string | null;
  has_unpublished_changes: boolean;
};

/** Drops empty and whitespace-only locales and trims the values. */
export function cleanI18n(value: I18n): I18n {
  return Object.fromEntries(
    Object.entries(value)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v !== ""),
  );
}

const perLocale = (locales: readonly string[], value: I18n = {}): I18n =>
  Object.fromEntries(locales.map((l) => [l, value[l] ?? ""]));

const sameI18n = (a: I18n, b: I18n) => {
  const x = cleanI18n(a);
  const y = cleanI18n(b);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...keys].every((k) => x[k] === y[k]);
};

const blankToNull = (v: string) => (v.trim() === "" ? null : v.trim());
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const isHttps = (v: string) => {
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

/** Phone field: `null` when empty, `undefined` when invalid. */
const phoneValue = (v: string): string | null | undefined =>
  v.trim() === "" ? null : (toE164(v) ?? undefined);

// ---------------------------------------------------------------------------
// Genel ayarlar
// ---------------------------------------------------------------------------

export type SettingsDraft = {
  slogan: I18n;
  whatsappPhone: string;
  whatsappMessage: I18n;
  address: string;
  mapUrl: string;
  openingHours: I18n;
  showClientLogos: boolean;
};

export type SettingsErrors = Partial<Record<"whatsappPhone" | "mapUrl", "phone" | "url">>;
export type SettingsPatch = Partial<Settings>;

export function settingsDraft(s: Settings, locales: readonly string[]): SettingsDraft {
  return {
    slogan: perLocale(locales, s.slogan_i18n),
    whatsappPhone: s.whatsapp_phone ? formatPhone(s.whatsapp_phone) : "",
    whatsappMessage: perLocale(locales, s.whatsapp_message_i18n),
    address: s.address ?? "",
    mapUrl: s.map_url ?? "",
    openingHours: perLocale(locales, s.opening_hours_i18n),
    showClientLogos: s.show_client_logos,
  };
}

/** Validates; when valid, returns only the changed columns (a trigger records "unpublished changes"). */
export function validateSettings(
  s: Settings,
  d: SettingsDraft,
): { errors: SettingsErrors; patch: SettingsPatch } {
  const errors: SettingsErrors = {};
  const phone = phoneValue(d.whatsappPhone);
  if (phone === undefined) errors.whatsappPhone = "phone";
  const mapUrl = blankToNull(d.mapUrl);
  if (mapUrl !== null && !isHttps(mapUrl)) errors.mapUrl = "url";
  if (Object.keys(errors).length) return { errors, patch: {} };

  const patch: SettingsPatch = {};
  if (!sameI18n(s.slogan_i18n, d.slogan)) patch.slogan_i18n = cleanI18n(d.slogan);
  if (phone !== s.whatsapp_phone) patch.whatsapp_phone = phone ?? null;
  if (!sameI18n(s.whatsapp_message_i18n, d.whatsappMessage))
    patch.whatsapp_message_i18n = cleanI18n(d.whatsappMessage);
  const address = blankToNull(d.address);
  if (address !== s.address) patch.address = address;
  if (mapUrl !== s.map_url) patch.map_url = mapUrl;
  if (!sameI18n(s.opening_hours_i18n, d.openingHours)) patch.opening_hours_i18n = cleanI18n(d.openingHours);
  if (d.showClientLogos !== s.show_client_logos) patch.show_client_logos = d.showClientLogos;
  return { errors, patch };
}

// ---------------------------------------------------------------------------
// Kartvizit
// ---------------------------------------------------------------------------

export type ContactDraft = {
  fullName: string;
  title: I18n;
  phone: string;
  email: string;
  showWhatsapp: boolean;
};
export type ContactErrors = Partial<{
  fullName: "required";
  phone: "phone";
  email: "email";
  showWhatsapp: "needsPhone";
}>;
export type ContactValues = Omit<Contact, "id" | "sort">;

export function contactDraft(c: Contact | null, locales: readonly string[]): ContactDraft {
  return {
    fullName: c?.full_name ?? "",
    title: perLocale(locales, c?.title_i18n),
    phone: c?.phone ? formatPhone(c.phone) : "",
    email: c?.email ?? "",
    showWhatsapp: c?.show_whatsapp ?? false,
  };
}

/** Name is required; title, phone and email are optional. The WhatsApp button requires a phone. */
export function validateContact(d: ContactDraft): { errors: ContactErrors; values: ContactValues | null } {
  const errors: ContactErrors = {};
  const fullName = d.fullName.trim().replace(/\s+/g, " ");
  if (!fullName) errors.fullName = "required";
  const phone = phoneValue(d.phone);
  if (phone === undefined) errors.phone = "phone";
  const email = blankToNull(d.email);
  if (email !== null && !EMAIL.test(email)) errors.email = "email";
  if (d.showWhatsapp && phone === null) errors.showWhatsapp = "needsPhone";
  if (Object.keys(errors).length) return { errors, values: null };
  return {
    errors,
    values: {
      full_name: fullName,
      title_i18n: cleanI18n(d.title),
      phone: phone ?? null,
      email,
      show_whatsapp: d.showWhatsapp,
    },
  };
}

// ---------------------------------------------------------------------------
// Ordering: `sort` may have gaps or duplicates (default 0); a move rewrites positions as 0..n-1.
// ---------------------------------------------------------------------------

type Sortable = { id: string; sort: number };

export function reorder<T extends Sortable>(
  items: readonly T[],
  index: number,
  delta: -1 | 1,
): { items: T[]; changes: { id: string; sort: number }[] } | null {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return null;
  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved!);
  const changes: { id: string; sort: number }[] = [];
  const result = next.map((item, i) => {
    if (item.sort === i) return item;
    changes.push({ id: item.id, sort: i });
    return { ...item, sort: i };
  });
  changes.sort((a, b) => a.id.localeCompare(b.id));
  return { items: result, changes };
}

/** Position of a new item: at the end. */
export const nextSort = (items: readonly Sortable[]) =>
  items.length ? Math.max(...items.map((i) => i.sort)) + 1 : 0;

/** A featured item with a custom image shows up untitled on the landing without a default-locale title. */
export const featuredTitleMissing = (f: Pick<Featured, "dish_id" | "title_i18n">, defaultLocale: string) =>
  f.dish_id === null && !f.title_i18n[defaultLocale]?.trim();

// ---------------------------------------------------------------------------
// Publish (Edge Function `publish-landing`)
// ---------------------------------------------------------------------------

export type PublishErrorKey = "buildFailed" | "notConfigured" | "forbidden" | "network" | "generic";
export type PublishOutcome =
  | { kind: "started"; publishedAt: string | null }
  | { kind: "tooSoon"; seconds: number }
  | { kind: "error"; key: PublishErrorKey };

/** Function response (status + body) → what the screen shows. `status` 0 means a network failure. */
export function publishOutcome(status: number, body: unknown): PublishOutcome {
  const b = (body && typeof body === "object" ? body : {}) as {
    error?: unknown;
    retry_after?: unknown;
    published_at?: unknown;
  };
  if (status >= 200 && status < 300)
    return { kind: "started", publishedAt: typeof b.published_at === "string" ? b.published_at : null };
  if (status === 429) {
    const s = Number(b.retry_after);
    return { kind: "tooSoon", seconds: Number.isFinite(s) && s > 0 ? Math.ceil(s) : 60 };
  }
  if (status === 0) return { kind: "error", key: "network" };
  if (status === 401 || status === 403) return { kind: "error", key: "forbidden" };
  if (b.error === "deploy_hook_failed") return { kind: "error", key: "buildFailed" };
  if (b.error === "not_configured") return { kind: "error", key: "notConfigured" };
  return { kind: "error", key: "generic" };
}
