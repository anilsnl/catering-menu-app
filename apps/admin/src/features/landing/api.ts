// Data access for the landing content screen (#28). Authorization lives in RLS: the landing tables
// and `landing_status()` are open to the catering admin only. Every write bumps the "unpublished
// changes" timestamp through a trigger (migration `landing_publish`). Publish calls the Edge Function
// `publish-landing`; build credentials (GitHub token, deploy hook) are function secrets only and never
// reach the client.
import type { Json } from "@cma/supabase";
import { supabase } from "../../supabase.ts";
import {
  publishOutcome,
  type Contact,
  type ContactValues,
  type Featured,
  type I18n,
  type PublishOutcome,
  type Settings,
  type SettingsPatch,
  type Slide,
  type Status,
} from "./form.ts";

const SETTINGS =
  "slogan_i18n, whatsapp_phone, whatsapp_message_i18n, address, map_url, opening_hours_i18n, show_client_logos";
const SLIDE = "id, image_path, title_i18n, subtitle_i18n, sort";
const FEATURED =
  "id, dish_id, image_path, title_i18n, subtitle_i18n, sort, dish:dishes(name_i18n, image_path, is_active)";
const CONTACT = "id, full_name, title_i18n, phone, email, show_whatsapp, sort";

export type SortTable = "landing_slides" | "landing_featured" | "landing_contacts";

/** Narrows a `jsonb` value to a text map (empty unless it is an object). */
const i18n = (v: Json | undefined): I18n =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"))
    : {};

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

type Row = Record<string, Json>;

const toSettings = (r: Row): Settings => ({
  slogan_i18n: i18n(r.slogan_i18n),
  whatsapp_phone: (r.whatsapp_phone as string | null) ?? null,
  whatsapp_message_i18n: i18n(r.whatsapp_message_i18n),
  address: (r.address as string | null) ?? null,
  map_url: (r.map_url as string | null) ?? null,
  opening_hours_i18n: i18n(r.opening_hours_i18n),
  show_client_logos: r.show_client_logos === true,
});

const toSlide = (r: Row): Slide => ({
  id: r.id as string,
  image_path: r.image_path as string,
  title_i18n: i18n(r.title_i18n),
  subtitle_i18n: i18n(r.subtitle_i18n),
  sort: Number(r.sort ?? 0),
});

const toFeatured = (r: Row): Featured => {
  const d = r.dish as Row | null;
  return {
    id: r.id as string,
    dish_id: (r.dish_id as string | null) ?? null,
    image_path: (r.image_path as string | null) ?? null,
    title_i18n: i18n(r.title_i18n),
    subtitle_i18n: i18n(r.subtitle_i18n),
    sort: Number(r.sort ?? 0),
    dish: d
      ? {
          name_i18n: i18n(d.name_i18n),
          image_path: (d.image_path as string | null) ?? null,
          is_active: d.is_active === true,
        }
      : null,
  };
};

const toContact = (r: Row): Contact => ({
  id: r.id as string,
  full_name: r.full_name as string,
  title_i18n: i18n(r.title_i18n),
  phone: (r.phone as string | null) ?? null,
  email: (r.email as string | null) ?? null,
  show_whatsapp: r.show_whatsapp === true,
  sort: Number(r.sort ?? 0),
});

const toStatus = (v: Json): Status => {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Row;
  return {
    last_published_at: (o.last_published_at as string | null) ?? null,
    content_changed_at: (o.content_changed_at as string | null) ?? null,
    has_unpublished_changes: o.has_unpublished_changes === true,
  };
};

export type LandingData = {
  settings: Settings;
  slides: Slide[];
  featured: Featured[];
  contacts: Contact[];
  status: Status;
};

export async function loadLanding(): Promise<LandingData> {
  const [settings, slides, featured, contacts, status] = await Promise.all([
    supabase.from("landing_settings").select(SETTINGS).eq("id", true).single(),
    supabase.from("landing_slides").select(SLIDE).order("sort").order("id"),
    supabase.from("landing_featured").select(FEATURED).order("sort").order("id"),
    supabase.from("landing_contacts").select(CONTACT).order("sort").order("id"),
    supabase.rpc("landing_status"),
  ]);
  return {
    settings: toSettings(check(settings) as Row),
    slides: (check(slides) as Row[]).map(toSlide),
    featured: (check(featured) as unknown as Row[]).map(toFeatured),
    contacts: (check(contacts) as Row[]).map(toContact),
    status: toStatus(check(status)),
  };
}

export async function loadStatus(): Promise<Status> {
  return toStatus(check(await supabase.rpc("landing_status")));
}

/** Writes only the changed columns; the returned row is the new state. */
export async function saveSettings(patch: SettingsPatch): Promise<Settings> {
  const row = check(
    await supabase.from("landing_settings").update(patch).eq("id", true).select(SETTINGS).single(),
  );
  return toSettings(row as Row);
}

export async function insertSlide(imagePath: string, sort: number): Promise<Slide> {
  const row = check(
    await supabase.from("landing_slides").insert({ image_path: imagePath, sort }).select(SLIDE).single(),
  );
  return toSlide(row as Row);
}

export async function updateTexts(
  table: "landing_slides" | "landing_featured",
  id: string,
  values: { title_i18n: I18n; subtitle_i18n: I18n },
): Promise<void> {
  check(await supabase.from(table).update(values).eq("id", id));
}

export async function deleteRow(table: SortTable, id: string): Promise<void> {
  check(await supabase.from(table).delete().eq("id", id));
}

/** Rows whose position changed after a move (a few rows at most; one update each). */
export async function saveOrder(table: SortTable, changes: { id: string; sort: number }[]): Promise<void> {
  const results = await Promise.all(
    changes.map((c) => supabase.from(table).update({ sort: c.sort }).eq("id", c.id)),
  );
  for (const r of results) check(r);
}

export async function insertFeatured(
  input: { dish_id: string; image_path?: never } | { image_path: string; dish_id?: never },
  sort: number,
): Promise<Featured> {
  const row = check(
    await supabase
      .from("landing_featured")
      .insert({ ...input, sort })
      .select(FEATURED)
      .single(),
  );
  return toFeatured(row as unknown as Row);
}

export type LibraryDish = { id: string; name_i18n: I18n; image_path: string | null };

/** Active dishes for "Pick from library". */
export async function loadDishes(): Promise<LibraryDish[]> {
  const rows = check(
    await supabase.from("dishes").select("id, name_i18n, image_path").eq("is_active", true),
  ) as Row[];
  return rows.map((r) => ({
    id: r.id as string,
    name_i18n: i18n(r.name_i18n),
    image_path: (r.image_path as string | null) ?? null,
  }));
}

export async function saveContact(id: string | null, values: ContactValues, sort: number): Promise<Contact> {
  const query = id
    ? supabase.from("landing_contacts").update(values).eq("id", id)
    : supabase.from("landing_contacts").insert({ ...values, sort });
  return toContact(check(await query.select(CONTACT).single()) as Row);
}

/**
 * "Publish": the function verifies the caller from the session (catering admin only), triggers the
 * build and records the publish time. The request has no body; the response is only
 * `{ ok, published_at }` or `{ error }`.
 */
export async function publishLanding(): Promise<PublishOutcome> {
  const { data, error } = await supabase.functions.invoke("publish-landing", { method: "POST" });
  if (!error) return publishOutcome(202, data);
  // FunctionsHttpError: `context` is the response itself; FunctionsFetchError: network failure
  const response = (error as { context?: unknown }).context;
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as unknown;
    return publishOutcome(response.status, body);
  }
  return publishOutcome(0, null);
}
