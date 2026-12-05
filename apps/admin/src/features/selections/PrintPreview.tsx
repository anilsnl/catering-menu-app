// Tam boy önizleme: yazdırılan sayfanın kendisi. "Yazdır" tarayıcının yazdırma penceresini açar
// (PDF için "PDF olarak kaydet"). Yazdırırken yalnızca belge basılır: atalar `data-print-ancestor` ile
// işaretlenir, yazdırma CSS'i kabuğun geri kalanını gizler (ortak düzen dosyalarına dokunmadan).
import { Button } from "@cma/ui";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider.tsx";
import { PageHeader } from "../../layout/PageHeader.tsx";
import * as api from "./api.ts";
import { PrintIcon } from "./icons.tsx";
import { KitchenDoc } from "./KitchenDoc.tsx";
import { buildMatrix, buildPacking } from "./kitchen.ts";
import { LABEL_TEMPLATE, layoutLabels } from "./labels.ts";
import { LabelsDoc } from "./LabelsDoc.tsx";
import { FirmsStatus, OpenWarning, useQuery } from "./OutputsView.tsx";
import { readOptions, readScope, rpcFirmIds, scopeFirms } from "./scope.ts";
import { BASE, type Shared } from "./shared.ts";
import { readNextStart, saveNextStart } from "./storage.ts";
import type { PrintFirm, PrintPortion, PrintSelection } from "./types.ts";
import { useLoad } from "./useLoad.ts";

/** Belgenin atalarını işaretler; yazdırma CSS'i yalnızca bu yolu bırakır. */
function usePrintIsolation(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const marked: Element[] = [];
    for (let el = ref.current?.parentElement; el; el = el.parentElement) {
      el.setAttribute("data-print-ancestor", "");
      marked.push(el);
    }
    return () => marked.forEach((el) => el.removeAttribute("data-print-ancestor"));
  }, [ref]);
}

type Doc = { firms: PrintFirm[]; portions: PrintPortion[]; selections: PrintSelection[] };

export function PrintPreview({ kind, tx, day, categories }: Shared & { kind: "kitchen" | "labels" }) {
  const { t } = tx;
  const auth = useAuth();
  const [params, setQuery] = useQuery();
  const scope = readScope(params);
  const options = readOptions(params);
  const [start] = useState(() => options.start ?? readNextStart() ?? 1);
  const scopeKey = `${params.get("kapsam") ?? ""}|${params.get("firma") ?? ""}`;

  // Önizleme canlı değil: okunurken/basılırken belge değişmesin
  const [doc] = useLoad<Doc>(`${kind}|${day}|${scopeKey}|${options.summary}|${options.packing}`, async () => {
    const firms = await api.loadPrintFirms(day);
    const ids = rpcFirmIds(firms, scope);
    const needPortions = kind === "kitchen" && options.summary;
    const needPeople = kind === "labels" || options.packing;
    const [portions, selections] = await Promise.all([
      needPortions ? api.loadPrintPortions(day, ids) : Promise.resolve([]),
      needPeople ? api.loadPrintSelections(day, ids) : Promise.resolve([]),
    ]);
    return { firms, portions, selections };
  });

  const cats = useMemo(
    () =>
      categories.status === "ready"
        ? [...categories.data].sort((a, b) => a.sort - b.sort || a.id - b.id)
        : [],
    [categories],
  );
  const ready = doc.status === "ready" && categories.status === "ready";
  const firms = doc.status === "ready" ? doc.data.firms : [];
  const scoped = scopeFirms(firms, scope);
  const openIn = scoped.filter((f) => f.boxes > 0 && !f.is_closed);

  const layout = useMemo(() => {
    if (doc.status !== "ready") return null;
    const groups = scopeFirms(doc.data.firms, scope).map((f) => ({
      firmId: f.firm_id,
      firmName: f.name,
      boxes: f.boxes,
      rows: doc.data.selections.filter((s) => s.firm_id === f.firm_id),
    }));
    return layoutLabels(groups, { start, separators: options.separators });
    // scope adresten türer; anahtarı yeterli
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, scopeKey, start, options.separators]);

  const [printedAt, setPrintedAt] = useState(() => Date.now());
  const [printed, setPrinted] = useState(false);
  const print = () => {
    flushSync(() => setPrintedAt(Date.now()));
    if (kind === "labels" && layout) saveNextStart(layout.nextStart);
    setPrinted(true);
    window.print();
  };

  // Çıktılar ekranındaki "Yazdır": önizleme açılır, belge hazır olunca bir kez yazdırma penceresi
  // (parametre hemen silinir; zamanlayıcı bu yüzden temizlenmez, bir kez çalışır)
  const auto = params.get("yazdir") === "1";
  const autoDone = useRef(false);
  useEffect(() => {
    if (!ready || !auto || autoDone.current) return;
    autoDone.current = true;
    setQuery({ yazdir: null });
    window.setTimeout(print, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, auto]);

  const root = useRef<HTMLDivElement>(null);
  usePrintIsolation(root);

  const back = new URLSearchParams(params);
  back.delete("yazdir");
  if (printed) back.delete("baslangic");
  const title = t(
    kind === "kitchen" ? "admin.selections.print.kitchenPreview" : "admin.selections.print.labelsPreview",
  );
  const empty =
    ready &&
    (kind === "labels"
      ? (layout?.labelCount ?? 0) === 0
      : scoped.every((f) => f.boxes === 0) || (!options.summary && !options.packing));

  return (
    <>
      <PageHeader
        title={title}
        eyebrow={tx.longDate(day)}
        actions={
          <>
            <Link className="sel-link" to={`${BASE}/ciktilar?${back}`}>
              {t("admin.selections.print.back")}
            </Link>
            <Button variant="primary" iconStart={<PrintIcon />} disabled={!ready || empty} onClick={print}>
              {t("admin.selections.print.print")}
            </Button>
          </>
        }
      />
      <div className="sel-preview-info" role="status">
        {ready ? <FirmsStatus tx={tx} firms={firms} /> : <span>{t("common.loading")}</span>}
        {ready && kind === "labels" && layout ? (
          <span data-preview-summary>
            {t("admin.selections.print.labelsSummary", {
              pages: layout.pages.length,
              labels: layout.labelCount,
              separators: layout.separatorCount,
            })}
          </span>
        ) : null}
        {ready ? <OpenWarning tx={tx} open={openIn} /> : null}
      </div>
      {doc.status === "error" || categories.status === "error" ? (
        <p role="alert" className="sel-alert">
          {t("admin.selections.loadError")}
        </p>
      ) : null}
      {kind === "labels" ? (
        <p className="sel-muted">
          {t("admin.selections.print.paper", {
            w: tx.number(LABEL_TEMPLATE.widthMm),
            h: tx.number(LABEL_TEMPLATE.heightMm),
            cols: LABEL_TEMPLATE.columns,
            rows: LABEL_TEMPLATE.rows,
          })}{" "}
          {t("admin.selections.outputs.printHint")}
        </p>
      ) : (
        <p className="sel-muted">{t("admin.selections.outputs.printHint")}</p>
      )}
      {empty ? <p className="sel-muted">{t("admin.selections.print.empty")}</p> : null}

      <div ref={root} data-print-root="" className={`sel-print sel-print--${kind}`}>
        {ready && !empty && kind === "labels" && layout ? (
          <LabelsDoc tx={tx} day={day} pages={layout.pages} categories={cats} />
        ) : null}
        {ready && !empty && kind === "kitchen" && doc.status === "ready" ? (
          <KitchenDoc
            tx={tx}
            day={day}
            scope={scope}
            firms={firms}
            scoped={scoped}
            matrix={buildMatrix(
              doc.data.portions,
              scoped.map((f) => ({ id: f.firm_id, name: f.name, boxes: f.boxes })),
              cats,
              tx.printText,
              tx.printLocale,
            )}
            packing={buildPacking(doc.data.selections, firms, cats, tx.printText, tx.printLocale)}
            categoryNames={cats.map((c) => tx.printText(c.name_i18n))}
            options={options}
            printedAt={printedAt}
            printedBy={auth.status === "ready" ? (auth.user.fullName ?? auth.user.email) : ""}
          />
        ) : null}
      </div>
    </>
  );
}
