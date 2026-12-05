// Kutu etiketleri (#41): A4 etiket kâğıdı ızgarası. Sayfalar açıkça çizilir; sayfa sayısı kesin.
// Kurallar (tasarım: EtiketA4, EtiketDetay): başlangıç konumundan önceki hücreler kullanılmış (boş
// basılır); firma ayırıcısı yeni satırın solundan başlar, gerekirse bir hücre boş kalır.

/**
 * Kâğıt şablonu (açık soru 8: A4, 2×10, 105×29,7 mm, kenarsız). Ayarlardan değiştirilebilir
 * olması #19'un işi; ekran bu nesneyi CSS değişkenlerine çevirir.
 */
export const LABEL_TEMPLATE = {
  columns: 2,
  rows: 10,
  widthMm: 105,
  heightMm: 29.7,
  /** Yazıcı kenara basamaz: tüm bilgi bu payın içinde. */
  safeMm: 3.5,
} as const;
export const LABELS_PER_PAGE = LABEL_TEMPLATE.columns * LABEL_TEMPLATE.rows;

export type LabelGroup<T> = { firmId: string; firmName: string; boxes: number; rows: T[] };

export type LabelCell<T> =
  /** Yarım kullanılmış sayfada daha önce kullanılmış hücre. */
  | { kind: "used" }
  /** Ayırıcıyı satır başına hizalamak için boş bırakılan hücre. */
  | { kind: "blank" }
  | {
      kind: "separator";
      firmId: string;
      firmName: string;
      boxes: number;
      /** Firmanın etiketlerinin bulunduğu sayfalar (1'den). */
      firstPage: number;
      lastPage: number;
    }
  | { kind: "label"; firmId: string; row: T };

export type LabelLayout<T> = {
  cells: LabelCell<T>[];
  pages: LabelCell<T>[][];
  labelCount: number;
  separatorCount: number;
  /** Aynı kâğıtla sonraki basım kaçıncı etiketten başlamalı. */
  nextStart: number;
};

export const clampStart = (n: number, perPage = LABELS_PER_PAGE) =>
  Math.min(perPage, Math.max(1, Math.trunc(n) || 1));

export function layoutLabels<T>(
  groups: readonly LabelGroup<T>[],
  options: { start: number; separators: boolean; columns?: number; perPage?: number },
): LabelLayout<T> {
  const columns = options.columns ?? LABEL_TEMPLATE.columns;
  const perPage = options.perPage ?? LABELS_PER_PAGE;
  const start = clampStart(options.start, perPage);
  const cells: LabelCell<T>[] = Array.from({ length: start - 1 }, () => ({ kind: "used" as const }));
  const page = (index: number) => Math.floor(index / perPage) + 1;
  let labelCount = 0;
  let separatorCount = 0;

  for (const g of groups) {
    if (g.rows.length === 0) continue;
    let sep: Extract<LabelCell<T>, { kind: "separator" }> | null = null;
    if (options.separators) {
      if (cells.length % columns !== 0) cells.push({ kind: "blank" });
      sep = {
        kind: "separator",
        firmId: g.firmId,
        firmName: g.firmName,
        boxes: g.boxes,
        firstPage: 0,
        lastPage: 0,
      };
      cells.push(sep);
      separatorCount++;
    }
    const first = cells.length;
    for (const row of g.rows) cells.push({ kind: "label", firmId: g.firmId, row });
    labelCount += g.rows.length;
    if (sep) {
      sep.firstPage = page(first);
      sep.lastPage = page(cells.length - 1);
    }
  }

  const printed = labelCount + separatorCount;
  const pages: LabelCell<T>[][] = [];
  if (printed > 0) for (let i = 0; i < cells.length; i += perPage) pages.push(cells.slice(i, i + perPage));
  return {
    cells,
    pages,
    labelCount,
    separatorCount,
    nextStart: printed > 0 ? (cells.length % perPage) + 1 : start,
  };
}

// ---------------------------------------------------------------------------
// Ad kısaltma: "SOYAD Ad". Soyad hiç kesilmez. Sığmazsa adlar baş harfe iner → küçük punto →
// son çare CSS'in "…"si. Genişlik kaba tahmin (büyük harf 1, küçük harf 0,8, boşluk/nokta 0,3 birim);
// bütçeler 22 ve 19 px Inter Bold için, sıra numarasına yer bırakarak ölçüldü.
// ---------------------------------------------------------------------------
const BUDGET = { lg: 16.5, sm: 19 } as const;

const width = (s: string) =>
  [...s].reduce((n, c) => {
    if (/[\s.'’-]/.test(c)) return n + 0.3;
    return n + (c === c.toLocaleLowerCase("tr") && c !== c.toLocaleUpperCase("tr") ? 0.8 : 1);
  }, 0);

export function displayName(
  lastName: string,
  firstName: string,
  locale: string,
): { text: string; size: "lg" | "sm" } {
  const last = lastName.trim().toLocaleUpperCase(locale);
  const first = firstName.trim().replace(/\s+/g, " ");
  const full = first ? `${last} ${first}` : last;
  if (width(full) <= BUDGET.lg) return { text: full, size: "lg" };
  const initials = first
    ? `${last} ${first
        .split(" ")
        .map((w) => `${[...w][0]!.toLocaleUpperCase(locale)}.`)
        .join(" ")}`
    : last;
  if (width(initials) <= BUDGET.lg) return { text: initials, size: "lg" };
  return { text: initials, size: "sm" };
}

/** Sıra numarasının önündeki kısa firma adı: ilk kelime, en çok 12 karakter. */
export const firmShortName = (name: string) => [...(name.trim().split(/\s+/)[0] ?? "")].slice(0, 12).join("");
