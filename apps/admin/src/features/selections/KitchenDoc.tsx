// A4 mutfak dökümü (#18). Tasarım: tuval "DokumMutfakA4". Sayfa 1 üretim özeti (aşçı), sayfa 2+
// firma bazında paketleme listesi. Tablolar akışlı basılır; firma adı ve sütun başlıkları `thead`'de,
// sayfa bölününce tarayıcı tekrar basar. Siyah-beyaz yazıcı: renge anlam yüklenmez.
import tenant from "virtual:tenant";
import type { Matrix, PackingGroup } from "./kitchen.ts";
import type { OutputOptions, Scope } from "./scope.ts";
import type { IsoDate, PrintFirm } from "./types.ts";
import type { Text } from "./useText.ts";

export type KitchenDocProps = {
  tx: Text;
  day: IsoDate;
  scope: Scope;
  /** Günün tüm firmaları (kapsam dışı açık firmalar not olarak yazılır). */
  firms: PrintFirm[];
  /** Kapsamdaki firmalar, teslim sırasıyla. */
  scoped: PrintFirm[];
  matrix: Matrix;
  packing: PackingGroup[];
  categoryNames: string[];
  options: OutputOptions;
  printedAt: number;
  printedBy: string;
};

const Box = () => <span className="sel-k-box" aria-hidden="true" />;

export function KitchenDoc(p: KitchenDocProps) {
  const { tx, day, options } = p;
  const { t } = tx;
  const K = "admin.selections.print";
  const inScope = p.scoped.filter((f) => f.boxes > 0);
  const total = inScope.reduce((n, f) => n + f.boxes, 0);
  const open = inScope.filter((f) => !f.is_closed);
  const ids = new Set(p.scoped.map((f) => f.firm_id));
  const excludedOpen = p.firms.filter((f) => !ids.has(f.firm_id) && !f.is_closed && f.boxes > 0);
  const printed = t(`${K}.printed`, { time: tx.time(new Date(p.printedAt).toISOString()), who: p.printedBy });
  const scopeLine = t(`${K}.scopeLine`, {
    mode: t(`admin.selections.outputs.mode.${p.scope.mode}`),
    firms: inScope.length,
    count: total,
    n: tx.number(total),
  });
  const allergens = (keys: string[]) =>
    keys.length
      ? t(`${K}.allergens`, { list: keys.map((k) => t(`admin.selections.allergen.${k}`)).join(", ") })
      : t(`${K}.noAllergens`);

  const warning = open.length ? (
    <p className="sel-k-warn" data-warning="not-final">
      <span className="sel-k-warn__mark" aria-hidden="true">
        !
      </span>
      <span>
        <strong>{t("admin.selections.status.notFinal").toLocaleUpperCase(tx.lang)}</strong> ·{" "}
        {t("admin.selections.outputs.warnOpen", {
          firms: open.map((f) => `${f.name} (${tx.time(f.deadline)})`).join(", "),
        })}
      </span>
    </p>
  ) : null;

  return (
    <article className="sel-kdoc" aria-label={t("admin.selections.kitchen.title")}>
      {options.summary ? (
        <section className="sel-k-sheet sel-k-summary" data-section="summary">
          <header className="sel-k-head">
            <div>
              <p className="sel-k-brand">
                <span className="sel-k-brand__mark" aria-hidden="true" />
                {tenant.name}
              </p>
              <h2 className="sel-k-title">{t("admin.selections.kitchen.title")}</h2>
            </div>
            <div className="sel-k-head__meta">
              <p className="sel-k-date">{tx.longDate(day)}</p>
              <p>{scopeLine}</p>
              <p>{printed}</p>
            </div>
          </header>
          {warning}
          {excludedOpen.map((f) => (
            <p key={f.firm_id} className="sel-k-note">
              {t(`${K}.excluded`, { firm: f.name, time: tx.time(f.deadline) })}
            </p>
          ))}

          <div className="sel-k-top">
            <div className="sel-k-total">
              <span className="sel-k-total__label">{t("admin.selections.excel.total")}</span>
              <span className="sel-k-total__n" data-total>
                {tx.number(total)}
              </span>
              <span>{t(`${K}.portionsBoxes`, { count: total, n: tx.number(total) })}</span>
            </div>
            <table className="sel-k-table sel-k-delivery">
              <caption className="visually-hidden">{t(`${K}.deliveryOrder`)}</caption>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{t(`${K}.deliveryOrder`)}</th>
                  <th scope="col" className="num">
                    {t(`${K}.boxes`)}
                  </th>
                  <th scope="col" className="num">
                    {t(`${K}.selectedActive`)}
                  </th>
                  <th scope="col" className="num">
                    {t(`${K}.cutoff`)}
                  </th>
                  <th scope="col" className="num">
                    {t(`${K}.delivery`)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {inScope.map((f, i) => (
                  <tr key={f.firm_id}>
                    <td>{i + 1}</td>
                    <th scope="row">{f.name}</th>
                    <td className="num strong">{tx.number(f.boxes)}</td>
                    <td className="num">
                      {tx.number(f.boxes)}/{tx.number(f.active_employees)}
                    </td>
                    <td className="num">
                      {tx.time(f.deadline)} {f.is_closed ? "✓" : t(`${K}.openShort`)}
                    </td>
                    <td className="num strong">{tx.clock(f.delivery_time)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <table className="sel-k-table sel-k-matrix" data-matrix>
            <caption className="visually-hidden">{t(`${K}.matrixCaption`)}</caption>
            <thead>
              <tr>
                <th scope="col">{t("admin.selections.excel.dish")}</th>
                <th scope="col" className="num sel-k-matrix__total">
                  {t("admin.selections.excel.total")}
                </th>
                {p.matrix.firms.map((f) => (
                  <th key={f.id} scope="col" className="num sel-k-matrix__firm">
                    <span>{f.name}</span>
                    <span className="sel-k-sub">
                      {t(`${K}.boxCount`, { count: f.boxes, n: tx.number(f.boxes) })}
                    </span>
                  </th>
                ))}
                <th scope="col" className="sel-k-matrix__ready">
                  {t(`${K}.ready`)}
                </th>
              </tr>
            </thead>
            {p.matrix.categories.map((c) => (
              <tbody key={c.id} data-category={c.key}>
                <tr className="sel-k-cat">
                  <th scope="rowgroup" colSpan={p.matrix.firms.length + 3}>
                    <div className="sel-k-cat__in">
                      <span>{c.name}</span>
                      <span className="sel-k-sub">{t(`${K}.variants`, { count: c.rows.length })}</span>
                    </div>
                  </th>
                </tr>
                {c.rows.map((r) => (
                  <tr key={r.dishId} className="sel-k-dish" data-dish={r.dishId}>
                    <th scope="row">
                      <span className="sel-k-dish__name">{r.name}</span>
                      {options.allergens ? (
                        <span className="sel-k-dish__alg">{allergens(r.allergens)}</span>
                      ) : null}
                    </th>
                    <td className="num sel-k-dish__total">{tx.number(r.total)}</td>
                    {r.cells.map((v, i) => (
                      <td key={p.matrix.firms[i]!.id} className="num sel-k-dish__cell">
                        {v ? tx.number(v) : "–"}
                      </td>
                    ))}
                    <td className="sel-k-center">
                      <Box />
                    </td>
                  </tr>
                ))}
                <tr className="sel-k-subtotal">
                  <th scope="row" className="num">
                    {t(`${K}.categoryTotal`, { category: c.name })}
                  </th>
                  <td className="num">{tx.number(c.total)}</td>
                  {c.cells.map((v, i) => (
                    <td key={p.matrix.firms[i]!.id} className="num">
                      {tx.number(v)}
                    </td>
                  ))}
                  <td />
                </tr>
              </tbody>
            ))}
          </table>
          <div className="sel-k-notes">{t(`${K}.notes`)}</div>
        </section>
      ) : null}

      {options.packing ? (
        <section className="sel-k-sheet sel-k-packing" data-section="packing">
          <header className="sel-k-head sel-k-head--small">
            <div>
              <p className="sel-k-brand">
                <span className="sel-k-brand__mark" aria-hidden="true" />
                {tenant.name} · {t("admin.selections.kitchen.title")}
              </p>
              <h2 className="sel-k-title sel-k-title--small">{t(`${K}.packingTitle`)}</h2>
            </div>
            <div className="sel-k-head__meta">
              <p className="sel-k-date sel-k-date--small">{tx.longDate(day)}</p>
              <p>
                {scopeLine} · {printed}
              </p>
            </div>
          </header>
          {options.summary ? null : warning}
          {p.packing.map((g) => (
            <table key={g.firm.id} className="sel-k-table sel-pack" data-firm={g.firm.id}>
              <caption className="visually-hidden">{t(`${K}.packingCaption`, { firm: g.firm.name })}</caption>
              <colgroup>
                <col className="sel-pack__col-seq" />
                <col className="sel-pack__col-name" />
                {p.categoryNames.map((c) => (
                  <col key={c} />
                ))}
                <col className="sel-pack__col-check" />
              </colgroup>
              <thead>
                <tr className="sel-pack__firm">
                  <th colSpan={p.categoryNames.length + 3} scope="colgroup">
                    <div className="sel-pack__firm-in">
                      <span className="sel-pack__name">{g.firm.name}</span>
                      <span className="sel-pack__boxes">
                        {t(`${K}.boxCount`, { count: g.firm.boxes, n: tx.number(g.firm.boxes) })}
                      </span>
                      {g.firm.closed ? null : (
                        <span className="sel-pack__open">
                          {t(`${K}.firmOpen`, { time: tx.time(g.firm.deadline) })}
                        </span>
                      )}
                      <span className="sel-pack__fields">
                        <span>
                          {t(`${K}.delivery`)} <b>{tx.clock(g.firm.deliveryTime)}</b>
                        </span>
                        <span>
                          {t(`${K}.departure`)} <span className="sel-pack__blank" />
                        </span>
                        <span>
                          {t(`${K}.packer`)} <span className="sel-pack__blank sel-pack__blank--wide" />
                        </span>
                      </span>
                    </div>
                  </th>
                </tr>
                <tr className="sel-pack__mix">
                  <td colSpan={p.categoryNames.length + 3}>
                    {g.mix
                      .map((m) => m.map((x) => `${x.name} ${tx.number(x.count)}`).join(" · "))
                      .join(" │ ")}
                  </td>
                </tr>
                <tr className="sel-pack__cols">
                  <th scope="col" className="num">
                    #
                  </th>
                  <th scope="col">{t(`${K}.name`)}</th>
                  {p.categoryNames.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                  <th scope="col" className="sel-k-center">
                    <span aria-hidden="true">✓</span>
                    <span className="visually-hidden">{t(`${K}.packed`)}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.seq} className="sel-pack__row">
                    <td className="num sel-k-sub">{r.seq}</td>
                    <th scope="row">
                      <b>{r.lastName}</b> {r.firstName}
                    </th>
                    {r.picks.map((d, i) => (
                      <td key={p.categoryNames[i]}>{d ?? "—"}</td>
                    ))}
                    <td className="sel-k-center">
                      <Box />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </section>
      ) : null}
    </article>
  );
}
