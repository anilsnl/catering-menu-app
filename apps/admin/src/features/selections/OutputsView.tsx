// Çıktılar (#18 tasarım notu, #41): gün ve firma kapsamı, mutfak dökümü ve kutu etiketleri kartları.
// Tasarım: tuval "AdminDokum". Basım dalga dalga yapılır; varsayılan kapsam kapanan firmalar.
import { Button, Chip, GlassCard, SegmentedControl, StatusPill, Stepper, Switch } from "@cma/ui";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "../../layout/PageHeader.tsx";
import * as api from "./api.ts";
import { DayBar, Tabs } from "./DayBar.tsx";
import { outputSheets } from "./excel.ts";
import { CheckIcon, ClockIcon, DownloadIcon, PrintIcon, WarningIcon } from "./icons.tsx";
import { buildMatrix, buildPacking, estimateKitchenPages } from "./kitchen.ts";
import { LABELS_PER_PAGE, layoutLabels } from "./labels.ts";
import {
  readOptions,
  readScope,
  rpcFirmIds,
  scopeFirms,
  scopeQuery,
  type Scope,
  type ScopeMode,
} from "./scope.ts";
import { BASE, type Shared } from "./shared.ts";
import { readNextStart } from "./storage.ts";
import { LIVE_MS } from "./SummaryView.tsx";
import type { PrintFirm } from "./types.ts";
import { useLoad } from "./useLoad.ts";
import type { Text } from "./useText.ts";

/** Adres parametrelerini günceller; `null` siler. Geçmişe yeni kayıt eklemez. */
export function useQuery() {
  const [params, setParams] = useSearchParams();
  const set = (next: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(next)) {
          if (v === null) p.delete(k);
          else p.set(k, v);
        }
        return p;
      },
      { replace: true },
    );
  return [params, set] as const;
}

/** Firmalar (sunucu `is_closed`), kesinleşmemiş gün için canlı. */
export function usePrintFirms(day: string, today: string) {
  const [firms, reload] = useLoad(`print-firms|${day}`, () => api.loadPrintFirms(day));
  const open = firms.status === "ready" && firms.data.some((f) => !f.is_closed);
  const live = day >= today && open;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => reload(true), LIVE_MS);
    return () => window.clearInterval(id);
  }, [live, reload]);
  return [firms, reload] as const;
}

/** Gün durumu: kaç firma kapandı, kesin sipariş, ilk açık kapanış. */
export function FirmsStatus({ tx, firms }: { tx: Text; firms: PrintFirm[] }) {
  const { t } = tx;
  const closed = firms.filter((f) => f.is_closed);
  const open = firms.filter((f) => !f.is_closed);
  const total = firms.reduce((n, f) => n + f.boxes, 0);
  const final = closed.reduce((n, f) => n + f.boxes, 0);
  const first = [...open].sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))[0];
  const all = firms.length > 0 && open.length === 0;
  return (
    <span className="sel-status">
      {all ? (
        <StatusPill tone="success" icon={<CheckIcon />}>
          {t("admin.selections.outputs.statusAllClosed")}
        </StatusPill>
      ) : (
        <StatusPill tone="warning" icon={<ClockIcon />}>
          {closed.length === 0
            ? t("admin.selections.outputs.statusNoneClosed")
            : t("admin.selections.outputs.statusSome", { closed: closed.length, total: firms.length })}
        </StatusPill>
      )}
      <span>
        {all
          ? t("admin.selections.outputs.orders", { count: total, n: tx.number(total) })
          : closed.length === 0
            ? t("admin.selections.outputs.ordersOpen", { count: total, n: tx.number(total) })
            : t("admin.selections.outputs.ordersPartial", { final: tx.number(final), n: tx.number(total) })}
        {first
          ? ` · ${t("admin.selections.outputs.nextClose", { time: tx.time(first.deadline), firm: first.name })}`
          : null}
      </span>
    </span>
  );
}

/** Kapsamda kapanmamış firma varsa: ekranda ve çıktıda "kesinleşmedi" uyarısı. */
export function OpenWarning({ tx, open }: { tx: Text; open: PrintFirm[] }) {
  if (open.length === 0) return null;
  return (
    <p className="sel-warn" data-warning="not-final">
      <WarningIcon />
      <span>
        <strong>{tx.t("admin.selections.status.notFinal")}:</strong>{" "}
        {tx.t("admin.selections.outputs.warnOpen", {
          firms: open.map((f) => `${f.name} (${tx.time(f.deadline)})`).join(", "),
        })}
      </span>
    </p>
  );
}

export function OutputsView({ tx, day, today, setDay, categories }: Shared) {
  const { t } = tx;
  const navigate = useNavigate();
  const [params, setQuery] = useQuery();
  const scope = readScope(params);
  const options = readOptions(params);
  const [stored] = useState(readNextStart);
  const start = options.start ?? stored ?? 1;
  const [firms] = usePrintFirms(day, today);
  const all = useMemo(() => (firms.status === "ready" ? firms.data : []), [firms]);

  const scoped = scopeFirms(all, scope);
  const withBoxes = scoped.filter((f) => f.boxes > 0);
  const boxes = scoped.reduce((n, f) => n + f.boxes, 0);
  const openIn = withBoxes.filter((f) => !f.is_closed);
  const kitchenPages = estimateKitchenPages(
    scoped.map((f) => f.boxes),
    options,
  );
  const labels = layoutLabels(
    scoped.map((f) => ({
      firmId: f.firm_id,
      firmName: f.name,
      boxes: f.boxes,
      rows: Array.from({ length: f.boxes }),
    })),
    { start, separators: options.separators },
  );
  const printLabel = openIn.length
    ? t("admin.selections.outputs.printAnyway")
    : t("admin.selections.outputs.print");

  const setScope = (s: Scope) => setQuery(scopeQuery(s));
  const pickMode = (mode: ScopeMode) =>
    setScope({ mode, ids: mode === "selected" ? scoped.map((f) => f.firm_id) : [] });
  const toggleFirm = (id: string) => {
    const ids = new Set(scoped.map((f) => f.firm_id));
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setScope({ mode: "selected", ids: all.filter((f) => ids.has(f.firm_id)).map((f) => f.firm_id) });
  };
  const flag = (key: string) => (on: boolean) => setQuery({ [key]: on ? null : "0" });
  const previewHref = (kind: "dokum" | "etiket", print = false) => {
    const p = new URLSearchParams(params);
    p.set("gun", day);
    if (kind === "etiket") p.set("baslangic", String(start));
    if (print) p.set("yazdir", "1");
    return `${BASE}/ciktilar/${kind}?${p}`;
  };

  const [excel, setExcel] = useState<"idle" | "busy" | "error">("idle");
  const downloadExcel = async () => {
    if (categories.status !== "ready") return;
    setExcel("busy");
    try {
      const ids = rpcFirmIds(all, scope);
      const [{ writeWorkbook, downloadBlob, toSafeFileName }, portions, selections] = await Promise.all([
        import("@cma/excel"),
        api.loadPrintPortions(day, ids),
        api.loadPrintSelections(day, ids),
      ]);
      const cats = categories.data;
      const matrix = buildMatrix(
        portions,
        scoped.map((f) => ({ id: f.firm_id, name: f.name, boxes: f.boxes })),
        cats,
        tx.printText,
        tx.printLocale,
      );
      const packing = buildPacking(selections, all, cats, tx.printText, tx.printLocale);
      const names = [...cats]
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .map((c) => tx.printText(c.name_i18n));
      const blob = await writeWorkbook(outputSheets(matrix, packing, names, t, options));
      downloadBlob(blob, `${toSafeFileName(t("admin.selections.excel.outputFile", { day }))}.xlsx`);
      setExcel("idle");
    } catch {
      setExcel("error");
    }
  };

  const ready = firms.status === "ready";
  const modeLabel = t(`admin.selections.outputs.mode.${scope.mode}`);

  return (
    <>
      <PageHeader title={t("admin.selections.outputsTitle")} actions={<Tabs tx={tx} base={BASE} />} />

      <DayBar tx={tx} day={day} today={today} onDay={setDay}>
        <div role="status" className="sel-status-wrap">
          {ready ? <FirmsStatus tx={tx} firms={all} /> : null}
          {ready ? <OpenWarning tx={tx} open={openIn} /> : null}
        </div>
      </DayBar>

      {firms.status === "error" ? (
        <p role="alert" className="sel-alert">
          {t("admin.selections.loadError")}
        </p>
      ) : null}
      {excel === "error" ? (
        <p role="alert" className="sel-alert">
          {t("admin.selections.excel.error")}
        </p>
      ) : null}

      <GlassCard className="sel-scope" padding="md" aria-labelledby="sel-scope-title">
        <h2 id="sel-scope-title" className="visually-hidden">
          {t("admin.selections.outputs.scopeTitle")}
        </h2>
        <div className="sel-scope__row">
          <SegmentedControl
            label={t("admin.selections.outputs.filter")}
            showLabel
            value={scope.mode}
            onChange={pickMode}
            options={(["closed", "all", "selected"] as const).map((m) => ({
              value: m,
              label: t(`admin.selections.outputs.filterOption.${m}`),
            }))}
          />
          <p className="sel-scope__count" role="status">
            {t("admin.selections.outputs.scope", {
              mode: modeLabel,
              firms: withBoxes.length,
              boxes: tx.number(boxes),
              count: boxes,
            })}
          </p>
        </div>
        {all.length ? (
          <div className="sel-chips" role="group" aria-label={t("admin.selections.outputs.chipsLabel")}>
            {all.map((f) => {
              const on = scoped.some((s) => s.firm_id === f.firm_id);
              const time = tx.time(f.deadline);
              return (
                // Ad görünen metinden oluşur (WCAG 2.5.3); "kutu" ve "kapandı" yalnızca ekran okuyucuya
                <Chip
                  key={f.firm_id}
                  selected={on}
                  onClick={() => toggleFirm(f.firm_id)}
                  className="sel-chip"
                >
                  <span>{f.name}</span>{" "}
                  <span className="sel-chip__n">
                    {tx.number(f.boxes)}
                    <span className="visually-hidden">
                      {" "}
                      {t("admin.selections.outputs.chipBoxes", { count: f.boxes })}
                    </span>
                  </span>{" "}
                  {f.is_closed ? (
                    <span className="sel-chip__st sel-chip__st--closed">
                      <span aria-hidden="true">✓ </span>
                      <span className="visually-hidden">{t("admin.selections.outputs.chipClosedSr")} </span>
                      {time}
                    </span>
                  ) : (
                    <span className="sel-chip__st sel-chip__st--open">
                      {t("admin.selections.outputs.chipOpen", { time })}
                    </span>
                  )}
                </Chip>
              );
            })}
          </div>
        ) : ready ? (
          <p className="sel-muted">{t("admin.selections.firms.empty")}</p>
        ) : null}
      </GlassCard>

      <div className="sel-cards">
        <GlassCard className="sel-out" aria-labelledby="sel-kitchen-title">
          <div className="sel-out__head">
            <KitchenThumb boxes={boxes} draft={openIn.length > 0} tx={tx} />
            <div className="sel-out__info">
              <h2 id="sel-kitchen-title" className="sel-out__title">
                {t("admin.selections.kitchen.title")}
              </h2>
              <p className="sel-muted">{t("admin.selections.kitchen.sub")}</p>
              <p className="sel-out__pages" data-pages="kitchen">
                <span className="sel-out__big">{tx.number(kitchenPages)}</span>{" "}
                {t("admin.selections.kitchen.pages", { count: kitchenPages })}
              </p>
              <p className="sel-out__sub">
                {boxes === 0
                  ? t(`admin.selections.kitchen.emptyScope.${scope.mode}`)
                  : kitchenPages === 0
                    ? t("admin.selections.kitchen.nothing")
                    : t("admin.selections.kitchen.scopeLine", {
                        portions: tx.number(boxes),
                        firms: withBoxes.length,
                      })}
              </p>
            </div>
          </div>
          <div className="sel-switches">
            <Switch
              label={t("admin.selections.kitchen.summary")}
              description={t("admin.selections.kitchen.summaryHint")}
              checked={options.summary}
              onChange={flag("ozet")}
            />
            <Switch
              label={t("admin.selections.kitchen.packing")}
              description={t("admin.selections.kitchen.packingHint")}
              checked={options.packing}
              onChange={flag("paket")}
            />
            <Switch
              label={t("admin.selections.kitchen.allergens")}
              description={t("admin.selections.kitchen.allergensHint")}
              checked={options.allergens}
              onChange={flag("alerjen")}
            />
          </div>
          <div className="sel-out__actions">
            <Button
              variant="primary"
              iconStart={<PrintIcon />}
              disabled={!ready || kitchenPages === 0}
              onClick={() => navigate(previewHref("dokum", true))}
            >
              {printLabel}
            </Button>
            <Link className="sel-link" to={previewHref("dokum")}>
              {t("admin.selections.outputs.preview")}
            </Link>
            <Button
              variant="secondary"
              iconStart={<DownloadIcon />}
              disabled={!ready || boxes === 0 || excel === "busy" || categories.status !== "ready"}
              onClick={() => void downloadExcel()}
            >
              {excel === "busy" ? t("admin.selections.excel.preparing") : t("admin.selections.excel.button")}
            </Button>
          </div>
        </GlassCard>

        <GlassCard className="sel-out" aria-labelledby="sel-labels-title">
          <div className="sel-out__head">
            <LabelsThumb start={start} cells={labels.pages[0] ?? []} />
            <div className="sel-out__info">
              <h2 id="sel-labels-title" className="sel-out__title">
                {t("admin.selections.labels.title")}
              </h2>
              <p className="sel-muted">{t("admin.selections.labels.sub", { count: LABELS_PER_PAGE })}</p>
              <p className="sel-out__pages" data-pages="labels">
                <span className="sel-out__big">{tx.number(labels.pages.length)}</span>{" "}
                {t("admin.selections.labels.pages", { count: labels.pages.length })}
              </p>
              <p className="sel-out__sub">
                {labels.labelCount === 0
                  ? t("admin.selections.labels.emptyScope")
                  : t(
                      options.separators
                        ? "admin.selections.labels.countWithSeparators"
                        : "admin.selections.labels.count",
                      {
                        boxes: tx.number(labels.labelCount),
                        separators: tx.number(labels.separatorCount),
                        total: tx.number(labels.labelCount + labels.separatorCount),
                      },
                    )}
                {labels.labelCount > 0 && start > 1
                  ? ` · ${t("admin.selections.labels.used", { count: start - 1 })}`
                  : null}
              </p>
              {labels.labelCount > 0 ? (
                <p className="sel-out__sub">
                  {labels.nextStart === 1
                    ? t("admin.selections.labels.full")
                    : t("admin.selections.labels.left", {
                        left: LABELS_PER_PAGE - labels.nextStart + 1,
                        next: labels.nextStart,
                      })}
                </p>
              ) : null}
            </div>
          </div>
          <div className="sel-switches">
            <Stepper
              label={t("admin.selections.labels.start")}
              value={start}
              min={1}
              max={LABELS_PER_PAGE}
              onChange={(n) => setQuery({ baslangic: String(n) })}
              decrementLabel={t("admin.selections.labels.startDec")}
              incrementLabel={t("admin.selections.labels.startInc")}
              format={(n) =>
                t("admin.selections.labels.startValue", {
                  n,
                  row: Math.ceil(n / 2),
                  side: t(n % 2 ? "admin.selections.labels.side.left" : "admin.selections.labels.side.right"),
                })
              }
              className="sel-stepper"
            />
            {stored && options.start === null ? (
              <p className="sel-field-hint">{t("admin.selections.labels.suggested", { n: stored })}</p>
            ) : null}
            <Switch
              label={t("admin.selections.labels.separators")}
              description={t("admin.selections.labels.separatorsHint")}
              checked={options.separators}
              onChange={flag("ayirici")}
            />
          </div>
          <div className="sel-out__actions">
            <Button
              variant="primary"
              iconStart={<PrintIcon />}
              disabled={!ready || labels.labelCount === 0}
              onClick={() => navigate(previewHref("etiket", true))}
            >
              {printLabel}
            </Button>
            <Link className="sel-link" to={previewHref("etiket")}>
              {t("admin.selections.outputs.preview")}
            </Link>
          </div>
        </GlassCard>
      </div>
      <p className="sel-muted sel-print-hint">{t("admin.selections.outputs.printHint")}</p>
    </>
  );
}

/** Kartın küçük kâğıt görseli (dekoratif). */
function KitchenThumb({ boxes, draft, tx }: { boxes: number; draft: boolean; tx: Text }) {
  return (
    <div className="sel-thumb" aria-hidden="true">
      <div className="sel-thumb__paper">
        <span className="sel-thumb__title" />
        <span className="sel-thumb__total">{tx.number(boxes)}</span>
        <span className="sel-thumb__lines" />
        <span className="sel-thumb__lines" />
        <span className="sel-thumb__lines" />
        {draft ? <span className="sel-thumb__draft">{tx.t("admin.selections.print.draftMark")}</span> : null}
      </div>
    </div>
  );
}

/** İlk etiket sayfasının küçük görseli: kullanılmış, başlangıç, ayırıcı ve etiket hücreleri (dekoratif). */
function LabelsThumb({ start, cells }: { start: number; cells: { kind: string }[] }) {
  return (
    <div className="sel-thumb" aria-hidden="true">
      <div className="sel-thumb__sheet">
        {Array.from({ length: LABELS_PER_PAGE }, (_, i) => {
          const kind = i + 1 === start && cells[i]?.kind !== "used" ? "start" : (cells[i]?.kind ?? "empty");
          return <span key={i} className={`sel-thumb__cell sel-thumb__cell--${kind}`} />;
        })}
      </div>
    </div>
  );
}
