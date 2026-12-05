import { BarChart, Button, GlassCard, IconButton, Select, StatusPill } from "@cma/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import { useAuth } from "../../auth/AuthProvider.tsx";
import { FIRM_PARAM, resolveFirm } from "../../layout/firmSelection.ts";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { useSelectedFirm, type Firm } from "../../layout/useSelectedFirm.ts";
import { loadFirms, loadReport } from "./api.ts";
import { ChevronLeft, ChevronRight, DownloadIcon } from "./icons.tsx";
import "./reconciliation.css";
import {
  addMonths,
  monthOf,
  parseMonth,
  sheetSpec,
  summarize,
  visibleRows,
  type Month,
  type ReconRow,
} from "./report.ts";
import { useText, type Text } from "./useText.ts";

/** Ay adreste: `?ay=YYYY-MM` (yoksa bu ay). Firma `?firma=` (#70). */
const MONTH_PARAM = "ay";

type Report =
  | { key: string; status: "loading" }
  | { key: string; status: "error"; forbidden: boolean }
  | { key: string; status: "ready"; rows: ReconRow[] };

type Firms = { status: "loading" | "error"; firms: Firm[] } | { status: "ready"; firms: Firm[] };

/** Takvim günü, tenant saat diliminde. */
const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );

/**
 * Günlük mutabakat (#26). Firma yetkilisi seçili firmasını (`useSelectedFirm`, #70), catering
 * yöneticisi sayfadaki firma seçiciyle herhangi bir firmayı görür. Sayılar `monthly_reconciliation`
 * RPC'sinden; toplam yalnızca kapanmış günlerden (kapanıştan sonra seçim değişmez). Excel tembel yüklenir.
 */
export default function ReconciliationPage() {
  const auth = useAuth();
  const tx = useText();
  const { t } = tx;
  const [params, setParams] = useSearchParams();
  const selection = useSelectedFirm();
  const catering = auth.status === "ready" && auth.role === "catering_admin";

  const today = useMemo(() => todayIn(tenant.timezone), []);
  const thisMonth = monthOf(today);
  const month: Month = parseMonth(params.get(MONTH_PARAM)) ?? thisMonth;

  // Catering yöneticisi: bütün firmalar (RLS); seçim adreste `?firma=`
  const [allFirms, setAllFirms] = useState<Firms>({ status: "loading", firms: [] });
  useEffect(() => {
    if (!catering) return;
    let cancelled = false;
    loadFirms()
      .then((firms) => !cancelled && setAllFirms({ status: "ready", firms }))
      .catch(() => !cancelled && setAllFirms({ status: "error", firms: [] }));
    return () => {
      cancelled = true;
    };
  }, [catering]);

  const firm = catering ? resolveFirm(allFirms.firms, params.get(FIRM_PARAM)) : selection.firm;
  const key = `${firm?.id ?? ""}|${month}`;
  const [report, setReport] = useState<Report>({ key, status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const [firmId, m] = key.split("|") as [string, Month];
    if (!firmId) return;
    let cancelled = false;
    loadReport(firmId, m)
      .then((rows) => !cancelled && setReport({ key, status: "ready", rows }))
      .catch(
        (err: unknown) =>
          !cancelled &&
          setReport({ key, status: "error", forbidden: (err as { code?: string })?.code === "42501" }),
      );
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  const current: Report = report.key === key ? report : { key, status: "loading" };
  const rows = current.status === "ready" ? visibleRows(current.rows, today) : [];
  const summary = summarize(rows);
  const monthLabel = tx.month(month);

  const setParam = (name: string, value: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set(name, value);
        return next;
      },
      { replace: true },
    );

  const [excel, setExcel] = useState<{ key: string; busy: boolean; done: string; error: string }>({
    key,
    busy: false,
    done: "",
    error: "",
  });
  const excelState = excel.key === key ? excel : { key, busy: false, done: "", error: "" };

  async function downloadExcel() {
    if (!firm || current.status !== "ready" || excelState.busy) return;
    setExcel({ key, busy: true, done: "", error: "" });
    try {
      const { writeWorkbook, downloadBlob, toSafeFileName } = await import("@cma/excel");
      const spec = sheetSpec(firm.name, rows, summary, {
        sheet: monthLabel,
        firm: t("admin.reconciliation.firm"),
        date: t("admin.reconciliation.table.date"),
        weekday: t("admin.reconciliation.table.weekday"),
        selected: t("admin.reconciliation.table.selected"),
        notSelected: t("admin.reconciliation.table.notSelected"),
        delivered: t("admin.reconciliation.table.deliveredExcel"),
        status: t("admin.reconciliation.table.status"),
        total: t("admin.reconciliation.table.total"),
        weekdayOf: tx.weekday,
        statusOf: (r) =>
          r.is_closed
            ? t("admin.reconciliation.table.closed")
            : t("admin.reconciliation.table.openExcel", { time: tx.time(r.deadline) }),
        closedDays: (count) => t("admin.reconciliation.table.closedDays", { count }),
      });
      const file = `${toSafeFileName(`${firm.name} ${t("admin.reconciliation.fileName")} ${monthLabel}`)}.xlsx`;
      downloadBlob(await writeWorkbook([spec]), file);
      setExcel({ key, busy: false, done: t("admin.reconciliation.excelDone", { file }), error: "" });
    } catch {
      setExcel({ key, busy: false, done: "", error: t("admin.reconciliation.excelError") });
    }
  }

  const ready = current.status === "ready" && !!firm;
  const header = (
    <PageHeader
      title={t("admin.nav.reconciliation")}
      eyebrow={
        firm ? `${firm.name} · ${t("admin.reconciliation.eyebrow")}` : t("admin.reconciliation.eyebrow")
      }
      actions={
        <>
          <div className="rec-month" role="group" aria-label={t("admin.reconciliation.month")}>
            <IconButton
              label={t("admin.reconciliation.prev")}
              icon={<ChevronLeft />}
              variant="plain"
              onClick={() => setParam(MONTH_PARAM, addMonths(month, -1))}
            />
            <span className="rec-month__label" aria-live="polite">
              <span className="visually-hidden">
                {t("admin.reconciliation.current", { month: monthLabel })}
              </span>
              <span aria-hidden="true">{monthLabel}</span>
            </span>
            <IconButton
              label={t("admin.reconciliation.next")}
              icon={<ChevronRight />}
              variant="plain"
              disabled={month >= thisMonth}
              onClick={() => setParam(MONTH_PARAM, addMonths(month, 1))}
            />
          </div>
          <Button
            iconStart={<DownloadIcon />}
            aria-disabled={!ready || excelState.busy || undefined}
            onClick={() => void downloadExcel()}
          >
            {t(excelState.busy ? "admin.reconciliation.excelBusy" : "admin.reconciliation.excel")}
          </Button>
        </>
      }
    />
  );

  const firmPicker =
    catering && allFirms.firms.length ? (
      <Select
        className="rec-firm"
        label={t("admin.reconciliation.firm")}
        options={allFirms.firms.map((f) => ({ value: f.id, label: f.name }))}
        value={firm?.id ?? ""}
        onChange={(e) => setParam(FIRM_PARAM, e.target.value)}
      />
    ) : null;

  let body;
  if (catering && allFirms.status !== "ready") {
    body =
      allFirms.status === "loading" ? (
        <Loading tx={tx} />
      ) : (
        <Problem tx={tx} text={t("admin.reconciliation.loadError")} />
      );
  } else if (!firm) {
    body = (
      <GlassCard padding="md" className="admin-notice">
        <p>{t(catering ? "admin.reconciliation.noFirms" : "admin.reconciliation.noFirm")}</p>
      </GlassCard>
    );
  } else if (current.status === "loading") {
    body = <Loading tx={tx} />;
  } else if (current.status === "error") {
    body = (
      <Problem
        tx={tx}
        text={t(current.forbidden ? "admin.reconciliation.forbidden" : "admin.reconciliation.loadError")}
        onRetry={current.forbidden ? undefined : () => setAttempt((n) => n + 1)}
      />
    );
  } else {
    body = (
      <ReportView
        tx={tx}
        firm={firm}
        monthLabel={monthLabel}
        rows={rows}
        summary={summary}
        excel={excelState}
      />
    );
  }

  return (
    <>
      {header}
      {firmPicker}
      {body}
    </>
  );
}

function Loading({ tx }: { tx: Text }) {
  return (
    <p className="admin-loading" role="status">
      {tx.t("common.loading")}
    </p>
  );
}

function Problem({ tx, text, onRetry }: { tx: Text; text: string; onRetry?: () => void }) {
  return (
    <GlassCard padding="md" className="admin-notice">
      <p role="alert">{text}</p>
      {onRetry ? <Button onClick={onRetry}>{tx.t("common.retry")}</Button> : null}
    </GlassCard>
  );
}

function ReportView({
  tx,
  firm,
  monthLabel,
  rows,
  summary,
  excel,
}: {
  tx: Text;
  firm: Firm;
  monthLabel: string;
  rows: ReconRow[];
  summary: ReturnType<typeof summarize>;
  excel: { done: string; error: string };
}) {
  const { t } = tx;
  const ids = useId();
  const n = tx.number;
  const top = Math.max(summary.active, ...rows.map((r) => r.selected_employees), 1);
  return (
    <>
      {/* Firma ya da ay değişince sonuç ekran okuyucuya bir kez okunur */}
      <p role="status" className="visually-hidden">
        {t("admin.reconciliation.announce", {
          firm: firm.name,
          month: monthLabel,
          days: summary.closedDays,
          total: n(summary.total),
        })}
      </p>
      <p role="status" className="rec-status">
        {excel.done}
      </p>
      <p role="alert" className="rec-error">
        {excel.error}
      </p>

      <div className="rec-stats">
        <GlassCard padding="md" className="rec-stat">
          <dl>
            <dt>{t("admin.reconciliation.stats.total")}</dt>
            <dd className="rec-stat__value" data-testid="rec-total">
              {n(summary.total)}
            </dd>
            <dd className="rec-stat__sub">
              {t("admin.reconciliation.stats.totalSub", { count: summary.closedDays })}
            </dd>
          </dl>
        </GlassCard>
        <GlassCard padding="md" className="rec-stat">
          <dl>
            <dt>{t("admin.reconciliation.stats.average")}</dt>
            <dd className="rec-stat__value">{n(summary.average)}</dd>
            <dd className="rec-stat__sub">
              {t("admin.reconciliation.stats.averageSub", { count: summary.active })}
            </dd>
          </dl>
        </GlassCard>
        <GlassCard padding="md" className="rec-stat">
          <dl>
            <dt>{t("admin.reconciliation.stats.participation")}</dt>
            <dd className="rec-stat__value">
              {summary.participation === null
                ? t("admin.reconciliation.stats.none")
                : t("admin.reconciliation.stats.participationValue", { value: n(summary.participation) })}
            </dd>
            <dd className="rec-stat__sub">{t("admin.reconciliation.stats.participationSub")}</dd>
          </dl>
        </GlassCard>
      </div>

      {rows.length ? (
        <>
          <GlassCard padding="none" className="rec-card" aria-labelledby={`${ids}-chart`}>
            <h2 id={`${ids}-chart`} className="rec-card__title">
              {t("admin.reconciliation.chart.title")}
            </h2>
            {/* Dar ekranda sütun değerleri görsel olarak gizlenir (ekran okuyucu okur; sayılar tabloda) */}
            <div className="rec-chart">
              <BarChart
                label={t("admin.reconciliation.chart.caption", { active: n(summary.active) })}
                max={top}
                format={n}
                data={rows.map((r) => ({
                  label: tx.dayNumber(r.day),
                  value: r.selected_employees,
                  highlight: !r.is_closed,
                }))}
              />
            </div>
          </GlassCard>

          <GlassCard padding="none" className="rec-card rec-card--table">
            <table className="rec-table">
              <caption className="visually-hidden">
                {t("admin.reconciliation.table.caption", { month: monthLabel })}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("admin.reconciliation.table.date")}</th>
                  <th scope="col" className="rec-num rec-col-selected">
                    {t("admin.reconciliation.table.selected")}
                  </th>
                  <th scope="col" className="rec-num">
                    {t("admin.reconciliation.table.notSelected")}
                  </th>
                  <th scope="col" className="rec-num">
                    {t("admin.reconciliation.table.delivered")}
                  </th>
                  <th scope="col">{t("admin.reconciliation.table.status")}</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.day} data-day={r.day}>
                    <th scope="row">
                      {tx.dayMonth(r.day)}, {tx.weekday(r.day)}
                    </th>
                    <td className="rec-num rec-col-selected">{n(r.selected_employees)}</td>
                    <td className="rec-num rec-muted">{n(r.not_selected)}</td>
                    <td className="rec-num rec-strong">
                      {t("admin.reconciliation.table.portions", {
                        count: r.selected_employees,
                        value: n(r.selected_employees),
                      })}
                    </td>
                    <td>
                      {r.is_closed ? (
                        <StatusPill tone="success">{t("admin.reconciliation.table.closed")}</StatusPill>
                      ) : (
                        <StatusPill tone="warning">
                          {t("admin.reconciliation.table.open", { time: tx.time(r.deadline) })}
                        </StatusPill>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t("admin.reconciliation.table.total")}</th>
                  <td className="rec-num rec-col-selected">{n(summary.total)}</td>
                  <td className="rec-num rec-muted">{n(summary.notSelected)}</td>
                  <td className="rec-num rec-strong">
                    {t("admin.reconciliation.table.portions", {
                      count: summary.total,
                      value: n(summary.total),
                    })}
                  </td>
                  <td>{t("admin.reconciliation.table.closedDays", { count: summary.closedDays })}</td>
                </tr>
              </tfoot>
            </table>
          </GlassCard>
        </>
      ) : (
        <GlassCard padding="md" className="admin-notice">
          <p className="secondary">{t("admin.reconciliation.empty")}</p>
        </GlassCard>
      )}
    </>
  );
}
