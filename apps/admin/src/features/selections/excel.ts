// Excel sayfaları (satırlar burada, dosya `@cma/excel` ile tarayıcıda yazılır; paket tembel yüklenir).
// Başlıklar sözlükten; metin hücresi her zaman metin (formül enjeksiyonu yok), Türkçe karakter korunur.
import type { Cell, SheetSpec } from "@cma/excel";
import type { Matrix, PackingGroup } from "./kitchen.ts";
import type { Summary } from "./summary.ts";

type T = (key: string) => string;
const K = "admin.selections.excel";

/** Firma × yemek: kategori, yemek, toplam, her firma için bir sütun; kategori sonunda ara toplam. */
function matrixSheet(name: string, matrix: Matrix, t: T): SheetSpec {
  const rows: Cell[][] = [];
  for (const c of matrix.categories) {
    for (const r of c.rows) rows.push([c.name, r.name, r.total, ...r.cells]);
    rows.push([c.name, t(`${K}.subtotal`), c.total, ...c.cells]);
  }
  return {
    name,
    columns: [
      { header: t(`${K}.category`), width: 16 },
      { header: t(`${K}.dish`), width: 30 },
      { header: t(`${K}.total`), width: 10 },
      ...matrix.firms.map((f) => ({ header: f.name, width: Math.max(10, Math.min(24, f.name.length + 2)) })),
    ],
    rows,
  };
}

/** Özet ekranı: mutfak listesi (`daily_portions`) ve firma × yemek dağılımı (`print_portions`). */
export function summarySheets(summary: Pick<Summary, "categories">, matrix: Matrix, t: T): SheetSpec[] {
  return [
    {
      name: t(`${K}.kitchenSheet`),
      columns: [
        { header: t(`${K}.category`), width: 16 },
        { header: t(`${K}.dish`), width: 30 },
        { header: t(`${K}.portions`), width: 10 },
      ],
      rows: summary.categories.flatMap((c) => c.items.map((i): Cell[] => [c.name, i.name, i.portions])),
    },
    matrixSheet(t(`${K}.byFirmSheet`), matrix, t),
  ];
}

/** Çıktılar ekranı: seçili kapsamın üretim özeti ve paketleme listesi. */
export function outputSheets(
  matrix: Matrix,
  packing: readonly PackingGroup[],
  categoryNames: readonly string[],
  t: T,
  options: { summary: boolean; packing: boolean },
): SheetSpec[] {
  const sheets: SheetSpec[] = [];
  if (options.summary) sheets.push(matrixSheet(t(`${K}.summarySheet`), matrix, t));
  if (options.packing)
    sheets.push({
      name: t(`${K}.packingSheet`),
      columns: [
        { header: t(`${K}.firm`), width: 24 },
        { header: t(`${K}.seq`), width: 6 },
        { header: t(`${K}.lastName`), width: 18 },
        { header: t(`${K}.firstName`), width: 18 },
        ...categoryNames.map((header) => ({ header, width: 22 })),
      ],
      rows: packing.flatMap((g) =>
        g.rows.map((r): Cell[] => [g.firm.name, r.seq, r.lastName, r.firstName, ...r.picks]),
      ),
    });
  return sheets;
}
