// Excel (.xlsx) okuma ve yazma, tarayıcıda (#17). Ekranlar bu paketi tembel yükler:
//   const { writeWorkbook, downloadBlob } = await import("@cma/excel");
// böylece kütüphaneler ilk yüke girmez. Sunucuya dosya gitmez; içe aktarmada satırlar RPC'ye
// ayrıştırılmış olarak gönderilir (tam telefon numarası istemcide ayrılır, ADR 0002).
import { readSheet } from "read-excel-file/browser";
import writeXlsxFile from "write-excel-file/browser";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type Cell = string | number | boolean | Date | null;

export type SheetSpec = {
  /** Sayfa adı; Excel sınırlarına göre kısaltılır ve temizlenir. */
  name: string;
  /** Başlıklar sözlükten gelir (tenant'ın dili); `width` karakter cinsinden. */
  columns: { header: string; width?: number; format?: string }[];
  rows: Cell[][];
};

/** Excel sayfa adı: en çok 31 karakter, `: \ / ? * [ ]` yok. */
function sheetName(name: string): string {
  const clean = name
    .replace(/[:\\/?*[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (clean || "Sayfa").slice(0, 31).trim();
}

/**
 * Çalışma kitabı üretir; ilk satır kalın başlık. Metin hücreleri her zaman metin olarak yazılır
 * (`=`, `+`, `-`, `@` ile başlasa da formül olmaz), sayılar sayı, tarihler tarih.
 */
export async function writeWorkbook(sheets: readonly SheetSpec[]): Promise<Blob> {
  const blob = await writeXlsxFile(
    sheets.map((s) => ({
      sheet: sheetName(s.name),
      columns: s.columns.map((c) => ({ width: c.width ?? Math.max(10, Math.min(40, c.header.length + 2)) })),
      data: [
        s.columns.map((c) => ({ value: c.header, type: String, fontWeight: "bold" as const })),
        ...s.rows.map((row) =>
          row.map((value, i) => {
            if (value === null) return null;
            const format = s.columns[i]?.format;
            if (typeof value === "string") return { value, type: String };
            if (typeof value === "number") return { value, type: Number, ...(format ? { format } : {}) };
            if (typeof value === "boolean") return { value, type: Boolean };
            return { value, type: Date, format: format ?? "dd.mm.yyyy" };
          }),
        ),
      ],
    })),
  ).toBlob();
  return blob.type === XLSX_MIME ? blob : new Blob([blob], { type: XLSX_MIME });
}

/** İlk sayfanın satırları (başlık dahil). Boş hücre `null`. */
export async function readFirstSheet(input: Blob | ArrayBuffer): Promise<Cell[][]> {
  const rows = await readSheet(input instanceof Blob ? input : new Blob([input]));
  return rows.map((row) => row.map((cell) => (cell === undefined ? null : cell)));
}

/** Dosya adı: Türkçe karakter kalır; işletim sistemlerinde yasak karakterler atılır. */
export function toSafeFileName(name: string): string {
  const clean = name
    .replace(/[\\/:]/g, "-")
    .replace(/["*?<>|]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.-]+|[\s.-]+$/g, "");
  return clean || "dosya";
}

/** Tarayıcıda indirme başlatır. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
