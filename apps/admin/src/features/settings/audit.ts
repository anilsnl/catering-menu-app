// Değişiklik kaydı (#19, #70): `settings_audit` satırlarını okunur cümleye çevirir. Kayıt trigger'la
// yazılır (`app.audit_settings`, `app.audit_admin_change`); `changes` yalnızca değişen kolonları
// `{ kolon: { old, new } }` biçiminde tutar. Kişi adları `admin_users()`'tan; kaldırılmış kişinin
// adı kaydın kendi `profiles` satırlarından bulunur.

export type AuditEntry = {
  id: number;
  at: string;
  actor: string | null;
  table_name: string;
  row_key: string | null;
  action: string;
  changes: Record<string, { old?: unknown; new?: unknown }>;
};

export type AuditFormat = {
  /** Sözlük (`admin.settings.audit.*` ve `admin.role.*`) */
  t: (key: string, params?: Record<string, string | number>) => string;
  /** Takvim günü: "19 Aralık 2026 Cumartesi" */
  date: (iso: string) => string;
  /** ISO gün numaraları → "Pzt, Sal, …" */
  weekdays: (days: number[]) => string;
};

export type Lookups = {
  people: ReadonlyMap<string, string>;
  firms: ReadonlyMap<string, string>;
  packages: ReadonlyMap<string, string>;
};

export type Described = { summary: string; fields: { label: string; from: string; to: string }[] };

const A = "admin.settings.audit.";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function buildLookups(input: {
  users: readonly { user_id: string; full_name: string | null; email: string }[];
  firms: readonly { id: string; name: string }[];
  packages: readonly { id: string; name: string }[];
  entries: readonly AuditEntry[];
}): Lookups {
  const people = new Map(input.users.map((u) => [u.user_id, str(u.full_name) ?? u.email]));
  const firms = new Map(input.firms.map((f) => [f.id, f.name]));
  for (const e of input.entries) {
    if (!e.row_key) continue;
    if (e.table_name === "profiles" && !people.has(e.row_key)) {
      const name = str(e.changes.full_name?.new) ?? str(e.changes.full_name?.old);
      if (name) people.set(e.row_key, name);
    }
    if (e.table_name === "firms" && !firms.has(e.row_key)) {
      const name = str(e.changes.name?.new) ?? str(e.changes.name?.old);
      if (name) firms.set(e.row_key, name);
    }
  }
  return { people, firms, packages: new Map(input.packages.map((p) => [p.id, p.name])) };
}

const person = (id: string | null | undefined, l: Lookups, f: AuditFormat) =>
  (id && l.people.get(id)) || f.t(`${A}unknownPerson`);
const firm = (id: unknown, l: Lookups, f: AuditFormat) =>
  (typeof id === "string" && l.firms.get(id)) || f.t(`${A}unknownFirm`);

/** Değişikliği yapan; yoksa (bakım, servis işlemi) "Sistem". */
export function actorName(e: AuditEntry, l: Lookups, f: AuditFormat): string {
  return e.actor ? person(e.actor, l, f) : f.t(`${A}system`);
}

/** Etiketi sözlükte olan kolonlar; diğerleri ham adla gösterilir. */
const FIELDS = new Set([
  "default_cutoff_time",
  "default_workdays",
  "login_max_attempts",
  "login_lock_minutes",
  "kvkk_url",
  "selection_retention_months",
  "timezone",
  "note",
  "name",
  "slug",
  "package_id",
  "quota",
  "cutoff_time",
  "delivery_time",
  "is_active",
  "role",
  "full_name",
]);

function value(col: string, v: unknown, l: Lookups, f: AuditFormat): string {
  if (col === "cutoff_time" && (v === null || v === undefined)) return f.t(`${A}defaultCutoff`);
  if (v === null || v === undefined || v === "") return f.t(`${A}empty`);
  switch (col) {
    case "default_cutoff_time":
    case "cutoff_time":
    case "delivery_time":
      return String(v).slice(0, 5);
    case "default_workdays":
      return Array.isArray(v) ? f.weekdays(v.map(Number)) : String(v);
    case "login_lock_minutes":
      return f.t(`${A}minutes`, { count: Number(v) });
    case "selection_retention_months":
      return f.t(`${A}months`, { count: Number(v) });
    case "is_active":
      return f.t(`${A}${v ? "active" : "inactive"}`);
    case "role":
      return f.t(`admin.role.${String(v)}`);
    case "package_id":
      return l.packages.get(String(v)) ?? f.t(`${A}unknownPackage`);
  }
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

function fields(e: AuditEntry, l: Lookups, f: AuditFormat, skip: readonly string[] = []) {
  return Object.entries(e.changes)
    .filter(([col]) => !skip.includes(col))
    .map(([col, c]) => ({
      label: FIELDS.has(col) ? f.t(`${A}field.${col}`) : col,
      from: value(col, c.old, l, f),
      to: value(col, c.new, l, f),
    }));
}

export function describeEntry(e: AuditEntry, l: Lookups, f: AuditFormat): Described {
  const s = (key: string, params?: Record<string, string>) => f.t(`${A}summary.${key}`, params);
  const c = e.changes;
  switch (e.table_name) {
    case "tenant_settings":
      return { summary: s("tenantSettings"), fields: fields(e, l, f) };

    case "service_days": {
      const date = f.date(e.row_key ?? "");
      if (e.action === "delete") return { summary: s("dayReset", { date }), fields: [] };
      const noteOnly = !("is_open" in c);
      const key = noteOnly ? "dayNote" : c.is_open?.new ? "dayOpened" : "dayClosed";
      const note = e.action === "insert" && !str(c.note?.new) ? ["note"] : [];
      return { summary: s(key, { date }), fields: fields(e, l, f, ["day", "is_open", ...note]) };
    }

    case "firms":
      return { summary: s("firm", { firm: firm(e.row_key, l, f) }), fields: fields(e, l, f) };

    case "profiles": {
      const name = person(e.row_key, l, f);
      if (e.action === "insert") {
        return {
          summary: s("adminAdded", { name, role: f.t(`admin.role.${String(c.role?.new)}`) }),
          fields: [],
        };
      }
      if (e.action === "delete") return { summary: s("adminRemoved", { name }), fields: [] };
      return { summary: s("adminChanged", { name }), fields: fields(e, l, f) };
    }

    case "firm_admins": {
      const name = person(e.row_key, l, f);
      return e.action === "delete"
        ? { summary: s("firmUnlinked", { name, firm: firm(c.firm_id?.old, l, f) }), fields: [] }
        : { summary: s("firmLinked", { name, firm: firm(c.firm_id?.new, l, f) }), fields: [] };
    }
  }
  return { summary: s("generic", { table: e.table_name }), fields: fields(e, l, f) };
}
