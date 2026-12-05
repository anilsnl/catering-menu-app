// A4 kutu etiketleri (#41). Tasarım: tuval "EtiketA4", "EtiketDetay". Sayfa başı 2×10 etiket,
// ölçüler mm (`LABEL_TEMPLATE`), kâğıt kenarsız. Kesim çizgileri ve "kullanılmış/boş" yazıları yalnızca
// ekranda; basılı çıktıda yok. Alerjen basılmaz (açık soru 9).
import type { CSSProperties } from "react";
import { displayName, firmShortName, LABEL_TEMPLATE, LABELS_PER_PAGE, type LabelCell } from "./labels.ts";
import type { Category, IsoDate, PrintSelection } from "./types.ts";
import type { Text } from "./useText.ts";

export type LabelsDocProps = {
  tx: Text;
  day: IsoDate;
  pages: LabelCell<PrintSelection>[][];
  /** Kategori sırasıyla. */
  categories: Category[];
};

export function LabelsDoc({ tx, day, pages, categories }: LabelsDocProps) {
  const { t } = tx;
  const K = "admin.selections.labels";
  const template = {
    "--label-w": `${LABEL_TEMPLATE.widthMm}mm`,
    "--label-h": `${LABEL_TEMPLATE.heightMm}mm`,
    "--label-cols": LABEL_TEMPLATE.columns,
    "--label-rows": LABEL_TEMPLATE.rows,
    "--label-safe": `${LABEL_TEMPLATE.safeMm}mm`,
  } as CSSProperties;
  const cats = categories.map((c) => {
    const name = tx.printText(c.name_i18n);
    return { key: c.key, name, letter: ([...name][0] ?? "?").toLocaleUpperCase(tx.printLocale) };
  });
  const date = tx.labelDate(day);
  const sepDate = tx.separatorDate(day).toLocaleUpperCase(tx.printLocale);

  const cell = (c: LabelCell<PrintSelection> | undefined, i: number) => {
    if (!c) return <div key={i} className="sel-label sel-label--empty" data-kind="empty" />;
    if (c.kind === "used" || c.kind === "blank")
      return (
        <div key={i} className="sel-label sel-label--skip" data-kind={c.kind}>
          <span className="sel-label__hint">{t(`${K}.cell.${c.kind}`)}</span>
        </div>
      );
    if (c.kind === "separator")
      return (
        <div key={i} className="sel-label sel-label--sep" data-kind="separator">
          <div className="sel-label__in sel-label__sep">
            <span className="sel-label__sep-top">
              {t(`${K}.separator`).toLocaleUpperCase(tx.printLocale)} · {sepDate}
            </span>
            <span className="sel-label__sep-row">
              <span className="sel-label__sep-firm">{c.firmName.toLocaleUpperCase(tx.printLocale)}</span>
              <span className="sel-label__sep-count">
                {t(`${K}.boxCount`, { count: c.boxes, n: tx.number(c.boxes) })}
              </span>
            </span>
            <span className="sel-label__sep-meta">
              {t(`${K}.separatorMeta`, { boxes: c.boxes, from: c.firstPage, to: c.lastPage })}
            </span>
          </div>
        </div>
      );
    const r = c.row;
    const name = displayName(r.last_name, r.first_name, tx.printLocale);
    return (
      <div key={i} className="sel-label" data-kind="label" data-employee={r.employee_id}>
        <div className="sel-label__in">
          <p className="sel-label__top">
            <span className={`sel-label__name sel-label__name--${name.size}`}>{name.text}</span>
            <span className="sel-label__seq">
              {firmShortName(r.firm_name)} ·{" "}
              <b>
                {r.firm_seq}/{r.firm_total}
              </b>
            </span>
          </p>
          <p className="sel-label__firm">
            <b>{r.firm_name}</b> · {date}
          </p>
          <ul className="sel-label__dishes">
            {cats.map((k) => {
              const dish = r.picks?.[k.key];
              const dishName = dish ? tx.printText(dish.name_i18n) : null;
              return (
                <li key={k.key} className="sel-label__dish-row">
                  <span className="sel-label__cat" title={k.name}>
                    {k.letter}
                  </span>
                  <span className={dishName ? "sel-label__dish" : "sel-label__dish sel-label__dish--none"}>
                    {dishName ?? "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  };

  return (
    <div className="sel-labels" style={template}>
      {pages.map((cells, p) => (
        <section
          key={p}
          className="sel-sheet"
          aria-label={t(`${K}.sheet`, { page: p + 1, pages: pages.length })}
          data-sheet={p + 1}
        >
          {Array.from({ length: LABELS_PER_PAGE }, (_, i) => cell(cells[i], i))}
        </section>
      ))}
    </div>
  );
}
