import type { EmployeeImportResult } from "@cma/supabase";
import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_ROWS,
  exportRows,
  groupImportResult,
  cleanNames,
  nameReview,
  parseEmployeeSheet,
  problemRows,
  renameRow,
  toImportPayload,
  type HeaderAliases,
  type ParsedRow,
} from "./excel.ts";

const aliases: HeaderAliases = {
  firstName: ["Ad", "Adı", "İsim", "First name"],
  lastName: ["Soyad", "Soyadı", "Last name"],
  phone: ["Telefon", "Cep telefonu", "Son 4 hane", "Phone"],
  fullName: ["Ad Soyad", "Adı Soyadı", "Full name"],
};

describe("Excel satır ayrıştırma", () => {
  it("başlık satırını bulur (büyük/küçük harf ve Türkçe karakter duyarsız), sütun sırası serbest", () => {
    const r = parseEmployeeSheet(
      [
        ["Aroma Yemek çalışan listesi", null, null],
        [null, null, null],
        ["TELEFON", "soyadı", "isim"],
        ["0532 123 45 67", "Yılmaz", "Ayşe"],
      ],
      aliases,
    );
    expect(r).toEqual({
      ok: true,
      fullNameColumn: false,
      rows: [{ line: 4, first_name: "Ayşe", last_name: "Yılmaz", last4: "4567" }],
    });
  });

  it("tam telefon istemcide son 4 haneye iner; sayı, +90, boşluk ve tire biçimleri", () => {
    const r = parseEmployeeSheet(
      [
        ["Ad", "Soyad", "Telefon"],
        ["Ayşe", "Yılmaz", "+90 (532) 123-45-21"],
        ["Mehmet", "Kaya", 5551230873],
        ["Elif", "Demir", "3390"],
        ["Can", "Öz", "12"],
        ["Zeynep", "Çelik", null],
      ],
      aliases,
    );
    expect(r.ok && r.rows.map((x) => x.last4)).toEqual(["4521", "0873", "3390", "", ""]);
  });

  it("tek sütunda ad soyad: son kelime soyad, gerisi ad", () => {
    const r = parseEmployeeSheet(
      [
        ["Sıra", "Adı Soyadı", "Cep Telefonu"],
        [1, "Ayşe Nur  Yılmaz", "0532 123 45 21"],
        [2, "Kaya", "0555 000 08 73"],
      ],
      aliases,
    );
    expect(r).toEqual({
      ok: true,
      fullNameColumn: true,
      rows: [
        { line: 2, first_name: "Ayşe Nur", last_name: "Yılmaz", last4: "4521", full_name: "Ayşe Nur Yılmaz" },
        { line: 3, first_name: "", last_name: "Kaya", last4: "0873", full_name: "Kaya" },
      ],
    });
  });

  it("boş satırları atlar, metni kırpar, satır numarası Excel'deki satırdır", () => {
    const r = parseEmployeeSheet(
      [
        ["Ad", "Soyad", "Telefon"],
        [null, null, null],
        ["  Ayşe  ", " Yılmaz ", "4521"],
        ["", "  ", null],
        [42, "Kaya", "0873"],
      ],
      aliases,
    );
    expect(r).toEqual({
      ok: true,
      fullNameColumn: false,
      rows: [
        { line: 3, first_name: "Ayşe", last_name: "Yılmaz", last4: "4521" },
        { line: 5, first_name: "42", last_name: "Kaya", last4: "0873" },
      ],
    });
  });

  it("başlık yoksa, dosya boşsa ya da çok uzunsa hata", () => {
    expect(parseEmployeeSheet([], aliases)).toEqual({ ok: false, error: "empty" });
    expect(parseEmployeeSheet([["Ad", "Soyad", "Telefon"]], aliases)).toEqual({ ok: false, error: "empty" });
    expect(
      parseEmployeeSheet(
        [
          ["Ad", "Soyad"],
          ["Ayşe", "Yılmaz"],
        ],
        aliases,
      ),
    ).toEqual({
      ok: false,
      error: "headers",
    });
    const many = [
      ["Ad", "Soyad", "Telefon"],
      ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => ["A", "B", "1234"]),
    ];
    expect(parseEmployeeSheet(many, aliases)).toEqual({ ok: false, error: "too_many" });
  });

  it("sunucuya giden satırda yalnızca ad, soyad ve son 4 hane var (tam telefon ve fazladan alan yok)", () => {
    const r = parseEmployeeSheet(
      [
        ["Ad", "Soyad", "Telefon", "Not"],
        ["Ayşe", "Yılmaz", "0532 123 45 21", "0532 123 45 21"],
      ],
      aliases,
    );
    if (!r.ok) throw new Error("ayrıştırılamadı");
    const payload = toImportPayload(r.rows);
    expect(payload).toEqual([{ first_name: "Ayşe", last_name: "Yılmaz", last4: "4521" }]);
    expect(JSON.stringify(payload)).not.toMatch(/532|phone/);
  });
});

describe("name split of a single name column (#101)", () => {
  const fromCell = (full_name: string, line = 2): ParsedRow => {
    const r = parseEmployeeSheet(
      [
        ["Ad Soyad", "Telefon"],
        ...Array.from({ length: line - 2 }, () => [null, null]),
        [full_name, "0532 111 22 33"],
      ],
      aliases,
    );
    if (!r.ok || !r.rows[0]) throw new Error("fixture row must parse");
    return r.rows[0];
  };

  it("flags rows whose split is a guess: more than two words, a single word, or no name at all", () => {
    expect(nameReview(fromCell("Ayşe Ak Yıldız"))).toBe("many");
    expect(nameReview(fromCell("Kaya"))).toBe("single");
    expect(nameReview(fromCell(""))).toBe("empty");
    expect(nameReview(fromCell("Ayşe Yılmaz"))).toBeNull();
    expect(nameReview({ line: 2, first_name: "Ayşe Nur", last_name: "Ak Yıldız", last4: "2233" })).toBeNull();
  });

  it("applies a manual correction, trimmed, and keeps the line, phone and original cell", () => {
    const row = fromCell("Ayşe Ak Yıldız");
    expect(row).toEqual({
      line: 2,
      first_name: "Ayşe Ak",
      last_name: "Yıldız",
      last4: "2233",
      full_name: "Ayşe Ak Yıldız",
    });
    expect(renameRow(row, { first_name: " Ayşe ", last_name: "Ak   Yıldız " })).toEqual({
      line: 2,
      first_name: "Ayşe",
      last_name: "Ak Yıldız",
      last4: "2233",
      full_name: "Ayşe Ak Yıldız",
    });
  });

  it("cleans names typed in the review the same way as a correction", () => {
    const typed = { ...fromCell("Ayşe Ak Yıldız"), first_name: " Ayşe ", last_name: "Ak  Yıldız " };
    expect(cleanNames(typed)).toEqual(renameRow(typed, { first_name: "Ayşe", last_name: "Ak Yıldız" }));
  });

  it("sends the corrected names and never the original cell", () => {
    const row = renameRow(fromCell("Ayşe Ak Yıldız"), { first_name: "Ayşe", last_name: "Ak Yıldız" });
    expect(toImportPayload([row])).toEqual([{ first_name: "Ayşe", last_name: "Ak Yıldız", last4: "2233" }]);
  });
});

describe("önizleme raporu", () => {
  const rows = [
    { line: 2, first_name: "Ayşe", last_name: "Yılmaz", last4: "4521" },
    { line: 3, first_name: "Selin", last_name: "Kaya", last4: "0873" },
    { line: 4, first_name: "Can", last_name: "Öz", last4: "" },
    { line: 5, first_name: "Elif", last_name: "Demir", last4: "1111" },
    { line: 6, first_name: "Ayşe", last_name: "YILMAZ", last4: "4521" },
    { line: 7, first_name: "Burak", last_name: "Şahin", last4: "6612" },
    { line: 8, first_name: "Mehmet", last_name: "Kaya", last4: "0873" },
  ];
  const result: EmployeeImportResult = {
    dry_run: true,
    summary: { insert: 2, reactivate: 1, exists: 1, duplicate: 1, invalid: 1, quota_exceeded: 1 },
    rows: [
      { row: 1, status: "insert" },
      { row: 2, status: "insert", reason: "login_conflict" },
      { row: 3, status: "invalid", reason: "last4" },
      { row: 4, status: "reactivate", employee_id: "e2" },
      { row: 5, status: "duplicate" },
      { row: 6, status: "quota_exceeded" },
      { row: 7, status: "exists", employee_id: "e1" },
    ],
  };

  it("sunucunun satır sırasını dosyadaki satıra eşler ve durumlara ayırır", () => {
    const g = groupImportResult(result, rows);
    expect(g.toWrite).toBe(3);
    expect(g.insert.map((r) => r.line)).toEqual([2, 3]);
    expect(g.reactivate.map((r) => r.line)).toEqual([5]);
    expect(g.exists.map((r) => r.line)).toEqual([8]);
    expect(g.duplicate.map((r) => r.line)).toEqual([6]);
    expect(g.invalid).toEqual([{ line: 4, first_name: "Can", last_name: "Öz", last4: "", reason: "last4" }]);
    expect(g.quota_exceeded.map((r) => r.line)).toEqual([7]);
    expect(g.loginConflicts.map((r) => r.line)).toEqual([3]);
  });

  it("indirilebilir rapor: hatalı, tekrar ve kontenjan dışı satırlar; tam telefon yok", () => {
    const g = groupImportResult(result, rows);
    const reason = (key: string) => `[${key}]`;
    expect(problemRows(g, reason)).toEqual([
      [4, "Can", "Öz", "", "[invalid.last4]"],
      [6, "Ayşe", "YILMAZ", "4521", "[duplicate]"],
      [7, "Burak", "Şahin", "6612", "[quota_exceeded]"],
    ]);
  });
});

describe("dışa aktarma", () => {
  it("ad, soyad, son 4 hane (metin) ve durum; anonim satırlar dışarıda", () => {
    expect(
      exportRows(
        [
          {
            first_name: "Ayşe",
            last_name: "Yılmaz",
            phone_last4: "0873",
            is_active: true,
            anonymized_at: null,
          },
          {
            first_name: "Elif",
            last_name: "Demir",
            phone_last4: "1111",
            is_active: false,
            anonymized_at: null,
          },
          {
            first_name: "—",
            last_name: "—",
            phone_last4: "0000",
            is_active: false,
            anonymized_at: "2026-12-01",
          },
        ],
        { active: "Aktif", inactive: "Pasif" },
      ),
    ).toEqual([
      ["Ayşe", "Yılmaz", "0873", "Aktif"],
      ["Elif", "Demir", "1111", "Pasif"],
    ]);
  });
});
