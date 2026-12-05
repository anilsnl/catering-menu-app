// Çalışan Excel'i (#17), saf mantık. Dosya tarayıcıda okunur (`@cma/excel`, ekranda tembel yüklenir);
// burada yalnızca hücreler satırlara çevrilir. Telefon hücresi istemcide son 4 haneye indirilir
// (`phoneLast4`) ve sunucuya yalnızca `{ first_name, last_name, last4 }` gider (ADR 0002).
import type { Cell, SheetSpec } from "@cma/excel";
import {
  phoneLast4,
  type EmployeeImportResult,
  type EmployeeImportRow,
  type EmployeeImportStatus,
} from "@cma/supabase";
import { normalizeName, type Employee } from "./logic.ts";

/** Bir dosyada en çok bu kadar satır; daha fazlası bölünerek aktarılır. */
export const MAX_IMPORT_ROWS = 2000;

/** Başlık satırını bulmak için en çok bu kadar satıra bakılır (üstte açıklama satırları olabilir). */
const HEADER_SCAN = 10;

/**
 * Her sütunun kabul edilen başlıkları (tenant'ın bütün dillerinde, sözlükten). `fullName`: ad ve soyad tek
 * sütundaysa (son kelime soyad sayılır).
 */
export type HeaderAliases = { firstName: string[]; lastName: string[]; phone: string[]; fullName?: string[] };

/**
 * An employee row of the file. `line`: the row number in Excel (from 1). `full_name`: the original cell when
 * first and last name share one column (#101); the split is a guess the admin can correct before writing.
 */
export type ParsedRow = {
  line: number;
  first_name: string;
  last_name: string;
  last4: string;
  full_name?: string;
};

export type ParseResult =
  | {
      ok: true;
      rows: ParsedRow[];
      /** Names came from a single column and were split by `splitFullName`. */
      fullNameColumn: boolean;
    }
  | { ok: false; error: "empty" | "headers" | "too_many" };

const text = (cell: Cell | undefined): string => {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).replace(/\s+/g, " ").trim();
};

function findColumns(row: readonly Cell[], aliases: HeaderAliases) {
  const keys = row.map((c) => normalizeName(text(c)));
  const find = (names: string[]) => {
    const wanted = new Set(names.map(normalizeName));
    return keys.findIndex((k) => k !== "" && wanted.has(k));
  };
  const phone = find(aliases.phone);
  if (phone < 0) return null;
  const firstName = find(aliases.firstName);
  const lastName = find(aliases.lastName);
  if (firstName >= 0 && lastName >= 0) return { firstName, lastName, phone, fullName: -1 };
  const fullName = find(aliases.fullName ?? []);
  return fullName >= 0 ? { firstName: -1, lastName: -1, phone, fullName } : null;
}

/** "Ayşe Nur Yılmaz" → ad "Ayşe Nur", soyad "Yılmaz". */
function splitFullName(full: string): [string, string] {
  const i = full.lastIndexOf(" ");
  return i < 0 ? ["", full] : [full.slice(0, i), full.slice(i + 1)];
}

/**
 * İlk sayfanın hücrelerinden çalışan satırları. Başlık satırı ilk 10 satırda aranır; sütun sırası serbest,
 * fazladan sütunlar yok sayılır. Boş satırlar atlanır. Telefon hücresinden yalnızca son 4 hane alınır;
 * 4 haneden kısaysa boş kalır ve sunucu satırı `invalid / last4` olarak raporlar.
 */
export function parseEmployeeSheet(rows: readonly (readonly Cell[])[], aliases: HeaderAliases): ParseResult {
  if (!rows.some((r) => r.some((c) => text(c) !== ""))) return { ok: false, error: "empty" };
  let headerAt = -1;
  let cols: ReturnType<typeof findColumns> = null;
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN) && !cols; i++) {
    cols = findColumns(rows[i] ?? [], aliases);
    if (cols) headerAt = i;
  }
  if (!cols) return { ok: false, error: "headers" };

  const out: ParsedRow[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const full = cols.fullName >= 0 ? text(r[cols.fullName]) : null;
    const [first, last] =
      full !== null ? splitFullName(full) : [text(r[cols.firstName]), text(r[cols.lastName])];
    const phone = r[cols.phone];
    if (!first && !last && !text(phone)) continue;
    const row: ParsedRow = {
      line: i + 1,
      first_name: first,
      last_name: last,
      last4: phoneLast4(phone) ?? "",
    };
    out.push(full !== null ? { ...row, full_name: full } : row);
  }
  if (out.length === 0) return { ok: false, error: "empty" };
  if (out.length > MAX_IMPORT_ROWS) return { ok: false, error: "too_many" };
  return { ok: true, rows: out, fullNameColumn: cols.fullName >= 0 };
}

/**
 * Why a split name needs the admin's eye: `many` when the cell has more than two words (the last word was
 * taken as the last name, but it may be two words, e.g. "Ayşe Ak Yıldız"), `single` when there is only one
 * word (a name is missing), `empty` when the name cell is empty (the row has only a phone). `null` for a
 * two-word cell or a file with separate name columns.
 */
export function nameReview(row: ParsedRow): "many" | "single" | "empty" | null {
  if (row.full_name === undefined) return null;
  const words = row.full_name.split(" ").filter(Boolean).length;
  if (words === 0) return "empty";
  return words > 2 ? "many" : words < 2 ? "single" : null;
}

const clean = (name: string) => name.replace(/\s+/g, " ").trim();

/** The row with the admin's correction of its first and last name. */
export const renameRow = (row: ParsedRow, names: { first_name: string; last_name: string }): ParsedRow => ({
  ...row,
  first_name: clean(names.first_name),
  last_name: clean(names.last_name),
});

/** The row with the names as typed in the review, trimmed and with single spaces. */
export const cleanNames = (row: ParsedRow): ParsedRow => renameRow(row, row);

/** `import_employees` girdisi: alanlar tek tek kurulur, böylece başka hiçbir değer (tam telefon) gitmez. */
export const toImportPayload = (rows: readonly ParsedRow[]): EmployeeImportRow[] =>
  rows.map((r) => ({ first_name: r.first_name, last_name: r.last_name, last4: r.last4 }));

export type ReportRow = ParsedRow & { reason?: string };

export type ImportGroups = Record<EmployeeImportStatus, ReportRow[]> & {
  /** Eklenen ama aynı giriş anahtarı başka aktif çalışanda olan satırlar. */
  loginConflicts: ReportRow[];
  /** Onaylanınca yazılacak satır sayısı (ekleme + yeniden aktif). */
  toWrite: number;
};

/** Sunucunun satır raporunu (`row`: gönderilen dizideki sıra, 1'den) dosyadaki satırlara eşler. */
export function groupImportResult(result: EmployeeImportResult, rows: readonly ParsedRow[]): ImportGroups {
  const g: ImportGroups = {
    insert: [],
    reactivate: [],
    exists: [],
    duplicate: [],
    invalid: [],
    quota_exceeded: [],
    loginConflicts: [],
    toWrite: 0,
  };
  for (const r of result.rows) {
    const src = rows[r.row - 1];
    if (!src || !(r.status in g)) continue;
    const item: ReportRow = r.reason ? { ...src, reason: r.reason } : { ...src };
    g[r.status].push(item);
    if (r.reason === "login_conflict") g.loginConflicts.push(item);
  }
  g.toWrite = g.insert.length + g.reactivate.length;
  return g;
}

/**
 * İndirilebilir rapor satırları: hatalı, dosyada tekrar eden ve kontenjanı aşan satırlar (eklenmeyecekler).
 * `reason` anahtarı sözlükte `admin.employees.import.reason.<anahtar>` olarak çevrilir.
 */
export function problemRows(g: ImportGroups, reason: (key: string) => string): Cell[][] {
  const rows: [ReportRow, string][] = [
    ...g.invalid.map((r): [ReportRow, string] => [r, `invalid.${r.reason ?? "row"}`]),
    ...g.duplicate.map((r): [ReportRow, string] => [r, "duplicate"]),
    ...g.quota_exceeded.map((r): [ReportRow, string] => [r, "quota_exceeded"]),
  ];
  return rows
    .sort((a, b) => a[0].line - b[0].line)
    .map(([r, key]) => [r.line, r.first_name, r.last_name, r.last4, reason(key)]);
}

/** Dışa aktarılan liste: Ad, Soyad, Son 4 hane (metin; baştaki 0 korunur), Durum. Anonim satırlar yazılmaz. */
export function exportRows(
  list: readonly Pick<Employee, "first_name" | "last_name" | "phone_last4" | "is_active" | "anonymized_at">[],
  status: { active: string; inactive: string },
): Cell[][] {
  return list
    .filter((e) => !e.anonymized_at)
    .map((e) => [e.first_name, e.last_name, e.phone_last4, e.is_active ? status.active : status.inactive]);
}

/** Sayfa tanımı yardımcı: başlıklar sözlükten gelir. */
export const sheet = (
  name: string,
  headers: readonly string[],
  rows: Cell[][],
  widths: number[] = [],
): SheetSpec => ({
  name,
  columns: headers.map((header, i) => ({ header, width: widths[i] ?? Math.max(12, header.length + 4) })),
  rows,
});
