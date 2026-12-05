// Çalışan ekranlarının (#16, #25, #17) Supabase taklidi: firmalar, çalışanlar, çakışma ve son seçim
// görünümleri, `import_employees` ve `anonymize_employee`. Kurallar veritabanındakilerle aynı tutulur
// (kontenjan, çakışma, içe aktarma durumları); yazmalar taklit veritabanını günceller ki yeniden
// yüklemede görünsün. Her istek gövdesi kaydedilir: tam telefon numarasının ağa çıkmadığı buradan denetlenir.
import { readFirstSheet, writeWorkbook, type Cell } from "@cma/excel";
import type { Download, Page, Request } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { SUPABASE } from "./fixtures.ts";

export const F = {
  aksoy: "00000000-0000-0000-0000-00000000f001",
  nova: "00000000-0000-0000-0000-00000000f002",
};

export type Firm = { id: string; name: string; quota: number };
export type Emp = {
  id: string;
  firm_id: string;
  first_name: string;
  last_name: string;
  phone_last4: string;
  is_active: boolean;
  anonymized_at: string | null;
  created_at: string;
};
export type Db = { firms: Firm[]; employees: Emp[]; last: Record<string, string> };

let seq = 0;
export const emp = (
  firm_id: string,
  first_name: string,
  last_name: string,
  phone_last4: string,
  more: Partial<Emp> = {},
): Emp => ({
  id: `00000000-0000-0000-0000-${(++seq).toString(16).padStart(12, "0")}`,
  firm_id,
  first_name,
  last_name,
  phone_last4,
  is_active: true,
  anonymized_at: null,
  created_at: "2026-11-01T08:00:00Z",
  ...more,
});

/** Veritabanındaki normalize_name ile aynı. */
const norm = (s: string) =>
  s
    .replace(/[çÇğĞıIİiöÖşŞüÜâÂîÎûÛ]/g, (c) => "cCgGiIIiOOsSuUaAiIuU"["çÇğĞıIİiöÖşŞüÜâÂîÎûÛ".indexOf(c)] ?? c)
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();

type Reply = { status: number; json: unknown };
export const pgError = (hint: string, code = "P0001"): Reply => ({
  status: 400,
  json: { code, message: "x", details: null, hint },
});

export type MockOptions = {
  /** Sıradaki ekleme / güncelleme yanıtları (verilmezse başarı). */
  insert?: Reply[];
  patch?: Reply[];
};

export async function mockEmployees(page: Page, db: Db, opts: MockOptions = {}) {
  const inserts = [...(opts.insert ?? [])];
  const patches = [...(opts.patch ?? [])];
  const calls = {
    posts: [] as Record<string, unknown>[],
    patches: [] as { id: string; body: Record<string, unknown> }[],
    rpc: [] as { fn: string; body: Record<string, unknown> }[],
    gets: [] as string[],
  };
  const bodies: string[] = [];
  /** Cross-firm search control: `fail` answers `search_employees` with a server error. */
  const search = { fail: false };
  page.on("request", (req: Request) => {
    if (req.url().startsWith(SUPABASE)) bodies.push(`${req.method()} ${req.url()} ${req.postData() ?? ""}`);
  });

  const activeIn = (firmId: string) => db.employees.filter((e) => e.firm_id === firmId && e.is_active).length;
  const quotaOf = (firmId: string) => db.firms.find((f) => f.id === firmId)?.quota ?? 0;
  const eqParam = (url: URL, name: string) => url.searchParams.get(name)?.replace(/^eq\./, "") ?? null;

  await page.route(`${SUPABASE}/rest/v1/firms*`, (route) => {
    const url = new URL(route.request().url());
    const id = eqParam(url, "id");
    const rows = id ? db.firms.filter((f) => f.id === id) : db.firms;
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? (rows[0] ?? null) : rows });
  });

  await page.route(`${SUPABASE}/rest/v1/employees*`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "HEAD") {
      const n = db.employees.filter((e) => e.is_active).length;
      return route.fulfill({
        status: 200,
        headers: { "content-range": `*/${n}`, "access-control-expose-headers": "content-range" },
        body: "",
      });
    }
    if (req.method() === "GET") {
      calls.gets.push(url.search);
      const firm = eqParam(url, "firm_id");
      return route.fulfill({ json: db.employees.filter((e) => !firm || e.firm_id === firm) });
    }
    if (req.method() === "POST") {
      const body = req.postDataJSON() as Emp;
      calls.posts.push(body as unknown as Record<string, unknown>);
      const reply = inserts.shift();
      if (reply) return route.fulfill(reply);
      if (activeIn(body.firm_id) >= quotaOf(body.firm_id)) return route.fulfill(pgError("quota_exceeded"));
      db.employees.push(emp(body.firm_id, body.first_name, body.last_name, body.phone_last4));
      return route.fulfill({ status: 201, body: "" });
    }
    if (req.method() === "PATCH") {
      const id = eqParam(url, "id") ?? "";
      const body = req.postDataJSON() as Partial<Emp>;
      calls.patches.push({ id, body: body as Record<string, unknown> });
      const reply = patches.shift();
      if (reply) return route.fulfill(reply);
      const e = db.employees.find((x) => x.id === id);
      if (e && body.is_active === true && !e.is_active && activeIn(e.firm_id) >= quotaOf(e.firm_id)) {
        return route.fulfill(pgError("quota_exceeded"));
      }
      if (e) Object.assign(e, body);
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 405, body: "" });
  });

  await page.route(`${SUPABASE}/rest/v1/employee_login_conflicts*`, (route) => {
    const firm = eqParam(new URL(route.request().url()), "firm_id");
    const groups = new Map<string, Emp[]>();
    for (const e of db.employees.filter((x) => x.is_active && x.firm_id === firm)) {
      const k = `${norm(e.last_name)}|${e.phone_last4}`;
      groups.set(k, [...(groups.get(k) ?? []), e]);
    }
    return route.fulfill({
      json: [...groups.entries()]
        .filter(([, list]) => list.length > 1)
        .map(([k, list]) => ({
          last_name_key: k.split("|")[0],
          phone_last4: k.split("|")[1],
          employee_ids: list.map((e) => e.id),
        })),
    });
  });

  await page.route(`${SUPABASE}/rest/v1/employee_last_selection*`, (route) => {
    const firm = eqParam(new URL(route.request().url()), "firm_id");
    return route.fulfill({
      json: db.employees
        .filter((e) => e.firm_id === firm && db.last[e.id])
        .map((e) => ({ employee_id: e.id, last_selected_at: db.last[e.id] })),
    });
  });

  await page.route(`${SUPABASE}/rest/v1/rpc/*`, (route) => {
    const req = route.request();
    const fn = new URL(req.url()).pathname.split("/").pop() ?? "";
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.rpc.push({ fn, body });
    if (fn === "anonymize_employee") {
      const e = db.employees.find((x) => x.id === body.p_employee_id);
      if (e)
        Object.assign(e, {
          first_name: "—",
          last_name: "—",
          phone_last4: "0000",
          is_active: false,
          anonymized_at: "2026-12-04T10:00:00Z",
        });
      return route.fulfill({ status: 204, body: "" });
    }
    if (fn === "import_employees") return route.fulfill({ json: importEmployees(db, body) });
    if (fn === "search_employees")
      return search.fail
        ? route.fulfill({ status: 500, json: { code: "XX000", message: "boom", details: null, hint: null } })
        : route.fulfill({ json: searchEmployees(db, body) });
    return route.fulfill({ status: 404, json: { message: "yok" } });
  });

  return { calls, bodies, search };
}

/**
 * `search_employees` mock: same matching, order and paging as
 * supabase/migrations/20261205073004_employee_search.sql (prefix of last name, first name, "first last" or
 * "last first"; at least 2 characters; active first; anonymized never; at most 100 rows).
 */
function searchEmployees(db: Db, body: Record<string, unknown>) {
  const q = norm(String(body.p_query ?? ""));
  if (q.length < 2) return [];
  const limit = Math.min(Math.max(Number(body.p_limit ?? 50), 1), 100);
  const offset = Math.max(Number(body.p_offset ?? 0), 0);
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return db.employees
    .filter((e) => !e.anonymized_at)
    .filter((e) => {
      const first = norm(e.first_name);
      const last = norm(e.last_name);
      return [last, first, `${first} ${last}`, `${last} ${first}`].some((k) => k.startsWith(q));
    })
    .sort(
      (a, b) =>
        Number(b.is_active) - Number(a.is_active) ||
        cmp(norm(a.last_name), norm(b.last_name)) ||
        cmp(norm(a.first_name), norm(b.first_name)) ||
        cmp(a.id, b.id),
    )
    .slice(offset, offset + limit)
    .map((e) => ({ ...e, firm_name: db.firms.find((f) => f.id === e.firm_id)?.name ?? "" }));
}

/** `import_employees` taklidi: supabase/migrations/20261204154528_employee_import.sql ile aynı kurallar. */
function importEmployees(db: Db, body: Record<string, unknown>) {
  const firmId = body.p_firm_id as string;
  const dry = body.p_dry_run !== false;
  const rows = body.p_rows as Record<string, unknown>[];
  const summary = { insert: 0, reactivate: 0, exists: 0, invalid: 0, duplicate: 0, quota_exceeded: 0 };
  const out: { row: number; status: keyof typeof summary; reason?: string; employee_id?: string }[] = [];
  const quota = db.firms.find((f) => f.id === firmId)?.quota ?? 0;
  let active = db.employees.filter((e) => e.firm_id === firmId && e.is_active).length;
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const first = String(r.first_name ?? "").trim();
    const last = String(r.last_name ?? "").trim();
    const last4 = String(r.last4 ?? "").trim();
    const push = (status: keyof typeof summary, reason?: string, employee_id?: string) => {
      summary[status]++;
      out.push({
        row: i + 1,
        status,
        ...(reason ? { reason } : {}),
        ...(employee_id ? { employee_id } : {}),
      });
    };
    if ("phone" in r) return push("invalid", "full_phone_not_allowed");
    if (!first || first.length > 80) return push("invalid", "first_name");
    if (!last || last.length > 80) return push("invalid", "last_name");
    if (!/^\d{4}$/.test(last4)) return push("invalid", "last4");
    const key = `${norm(last)}|${last4}|${norm(first)}`;
    if (seen.has(key)) return push("duplicate");
    seen.add(key);
    const same = db.employees
      .filter(
        (e) =>
          e.firm_id === firmId &&
          norm(e.last_name) === norm(last) &&
          e.phone_last4 === last4 &&
          norm(e.first_name) === norm(first),
      )
      .sort((a, b) => Number(b.is_active) - Number(a.is_active))[0];
    if (same?.is_active) return push("exists", undefined, same.id);
    if (active >= quota) return push("quota_exceeded");
    active++;
    if (same) {
      if (!dry) same.is_active = true;
      return push("reactivate", undefined, same.id);
    }
    const conflict = db.employees.some(
      (e) =>
        e.firm_id === firmId && e.is_active && norm(e.last_name) === norm(last) && e.phone_last4 === last4,
    );
    const created = emp(firmId, first, last, last4);
    if (!dry) db.employees.push(created);
    push("insert", conflict ? "login_conflict" : undefined, dry ? undefined : created.id);
  });
  return { dry_run: dry, summary, rows: out };
}

/** Testte .xlsx dosyası üretir (uygulamanın kullandığı paketle). */
export async function xlsx(rows: Cell[][], headers = ["Ad", "Soyad", "Telefon"]) {
  const blob = await writeWorkbook([{ name: "Liste", columns: headers.map((header) => ({ header })), rows }]);
  return {
    name: "calisanlar.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await blob.arrayBuffer()),
  };
}

/** İndirilen .xlsx'in satırları. */
export async function readDownload(download: Download) {
  const path = await download.path();
  return readFirstSheet(new Blob([await readFile(path)]));
}
