// Özet: mutfağın o gün kaç porsiyon hangi yemeği üreteceği ve firma bazında katılım (#18).
// Sayılar `daily_portions` / `firm_participation` dönüşüyle birebir; kesinleşme firmanın kendi kapanışında.
import { Button, DishImage, GlassCard, ProgressBar, StatusPill } from "@cma/ui";
import { imageUrl } from "@cma/supabase/images";
import { useEffect, useMemo, useState } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import * as api from "./api.ts";
import { DayBar, Tabs } from "./DayBar.tsx";
import { summarySheets } from "./excel.ts";
import { CheckIcon, ClockIcon, DownloadIcon } from "./icons.tsx";
import { buildMatrix } from "./kitchen.ts";
import { BASE, type Shared } from "./shared.ts";
import { buildSummary, type Summary } from "./summary.ts";
import { useLoad } from "./useLoad.ts";

/** Kapanmamış gün ekranda açıkken yenileme aralığı. */
export const LIVE_MS = 30_000;

export function SummaryView({ tx, day, today, setDay, categories }: Shared) {
  const { t } = tx;
  const [data, reload] = useLoad(`summary|${day}`, () => api.loadSummary(day));
  const [now, setNow] = useState(() => Date.now());

  const summary = useMemo<Summary | null>(() => {
    if (data.status !== "ready" || categories.status !== "ready") return null;
    return buildSummary({ ...data.data, categories: categories.data, now, text: tx.text, locale: tx.lang });
  }, [data, categories, now, tx]);

  // Kapanışa kadar canlı: 30 sn'de bir sessiz yenile (geçmiş ve kesinleşmiş gün sabit)
  const live = day >= today && summary !== null && !summary.final;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
      reload(true);
    }, LIVE_MS);
    return () => window.clearInterval(id);
  }, [live, reload]);

  const [excel, setExcel] = useState<"idle" | "busy" | "error">("idle");
  const downloadExcel = async () => {
    if (!summary || categories.status !== "ready") return;
    setExcel("busy");
    try {
      const [{ writeWorkbook, downloadBlob, toSafeFileName }, firms, portions] = await Promise.all([
        import("@cma/excel"),
        api.loadPrintFirms(day),
        api.loadPrintPortions(day, null),
      ]);
      const matrix = buildMatrix(
        portions,
        firms.map((f) => ({ id: f.firm_id, name: f.name, boxes: f.boxes })),
        categories.data,
        tx.text,
        tx.lang,
      );
      const blob = await writeWorkbook(summarySheets(summary, matrix, t));
      downloadBlob(blob, `${toSafeFileName(t("admin.selections.excel.kitchenFile", { day }))}.xlsx`);
      setExcel("idle");
    } catch {
      setExcel("error");
    }
  };

  const ready = summary !== null;
  const failed = data.status === "error" || categories.status === "error";
  const empty = ready && summary.categories.length === 0;

  return (
    <>
      <PageHeader
        title={t("admin.selections.title")}
        eyebrow={t("admin.selections.eyebrow", { date: tx.longDate(day) })}
        actions={
          <>
            <Tabs tx={tx} base={BASE} />
            <Button
              variant="primary"
              iconStart={<DownloadIcon />}
              disabled={!ready || empty || excel === "busy"}
              onClick={() => void downloadExcel()}
            >
              {excel === "busy"
                ? t("admin.selections.excel.preparing")
                : t("admin.selections.excel.summaryButton")}
            </Button>
          </>
        }
      />
      {excel === "error" ? (
        <p role="alert" className="sel-alert">
          {t("admin.selections.excel.error")}
        </p>
      ) : null}

      <DayBar tx={tx} day={day} today={today} onDay={setDay}>
        <p role="status" className="sel-status">
          {!ready ? null : summary.final ? (
            <StatusPill tone="success" icon={<CheckIcon />}>
              {t("admin.selections.status.final")}
            </StatusPill>
          ) : (
            <StatusPill tone="warning" icon={<ClockIcon />}>
              {t("admin.selections.status.notFinal")}
            </StatusPill>
          )}
          {ready && live ? <span className="sel-muted">{t("admin.selections.live")}</span> : null}
        </p>
      </DayBar>

      {failed ? (
        <GlassCard className="sel-message" role="alert">
          <p>{t("admin.selections.loadError")}</p>
          <Button variant="secondary" onClick={() => reload()}>
            {t("common.retry")}
          </Button>
        </GlassCard>
      ) : !ready ? (
        <p className="sel-muted" role="status">
          {t("common.loading")}
        </p>
      ) : (
        <SummaryBody summary={summary} tx={tx} empty={empty} />
      )}
    </>
  );
}

function SummaryBody({ summary, tx, empty }: { summary: Summary; tx: Shared["tx"]; empty: boolean }) {
  const { t } = tx;
  const s = summary;
  const firmsTotal = s.firms.length;
  return (
    <>
      <section className="sel-stats" aria-label={t("admin.selections.stats.label")}>
        <GlassCard className="sel-stat" padding="md">
          <h2 className="sel-stat__label">{t("admin.selections.stats.delivered")}</h2>
          <p className="sel-stat__value" data-stat="delivered">
            {tx.number(s.delivered)}
          </p>
          <p className="sel-stat__hint">
            {t("admin.selections.stats.deliveredHint", {
              percent: tx.percent(s.active ? s.delivered / s.active : 0),
              count: s.active,
              active: tx.number(s.active),
            })}
          </p>
        </GlassCard>
        <GlassCard className="sel-stat" padding="md">
          <h2 className="sel-stat__label">{t("admin.selections.stats.notSelected")}</h2>
          <p className="sel-stat__value" data-stat="not-selected">
            {tx.number(s.notSelected)}
          </p>
          <p className="sel-stat__hint">{t("admin.selections.stats.notSelectedHint")}</p>
        </GlassCard>
        <GlassCard className={s.final ? "sel-stat sel-stat--final" : "sel-stat sel-stat--open"} padding="md">
          <h2 className="sel-stat__label">{t("admin.selections.stats.closing")}</h2>
          <p className="sel-stat__value" data-stat="closing">
            {s.final
              ? t("admin.selections.status.final")
              : t("admin.selections.stats.closingProgress", { closed: s.closedCount, total: firmsTotal })}
          </p>
          <p className="sel-stat__hint">
            {s.final
              ? t("admin.selections.stats.closingFinalHint")
              : s.nextDeadline
                ? t("admin.selections.stats.closingNext", { time: tx.time(s.nextDeadline) })
                : t("admin.selections.stats.closingNone")}
          </p>
        </GlassCard>
      </section>

      <div className="sel-columns">
        <GlassCard className="sel-panel sel-panel--dishes" aria-labelledby="sel-dishes-title">
          <div className="sel-panel__head">
            <h2 id="sel-dishes-title" className="sel-panel__title">
              {t("admin.selections.dishes.title")}
            </h2>
            {s.final ? (
              <StatusPill tone="success" icon={<CheckIcon />}>
                {t("admin.selections.status.final")}
              </StatusPill>
            ) : (
              <StatusPill tone="warning" icon={<ClockIcon />}>
                {t("admin.selections.status.notFinal")}
              </StatusPill>
            )}
          </div>
          {empty ? (
            <p className="sel-muted">{t("admin.selections.empty")}</p>
          ) : (
            s.categories.map((c) => (
              <section key={c.id} className="sel-cat" aria-labelledby={`sel-cat-${c.id}`}>
                <h3 id={`sel-cat-${c.id}`} className="sel-cat__title">
                  <span>{c.name}</span>
                  <span className="sel-muted">
                    {t("admin.selections.dishes.categoryTotal", { count: c.total, n: tx.number(c.total) })}
                  </span>
                </h3>
                <ul className="sel-dishes">
                  {c.items.map((i) => (
                    <li key={i.dishId} className="sel-dish" data-dish={i.dishId}>
                      <DishImage
                        alt=""
                        size="sm"
                        className="sel-dish__img"
                        src={i.imagePath ? imageUrl(tenant.supabase.url, "dishes", i.imagePath, 400) : null}
                      />
                      <span className="sel-dish__name">{i.name}</span>
                      <ProgressBar
                        label={i.name}
                        value={i.portions}
                        max={Math.max(s.delivered, 1)}
                        valueText={t("admin.selections.dishes.bar", {
                          count: i.portions,
                          n: tx.number(i.portions),
                        })}
                        className="sel-dish__bar"
                      />
                      <span className="sel-dish__count" data-portions>
                        {tx.number(i.portions)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </GlassCard>

        <GlassCard className="sel-panel sel-panel--firms" aria-labelledby="sel-firms-title">
          <h2 id="sel-firms-title" className="sel-panel__title">
            {t("admin.selections.firms.title")}
          </h2>
          {s.firms.length === 0 ? (
            <p className="sel-muted">{t("admin.selections.firms.empty")}</p>
          ) : (
            <ul className="sel-firms">
              {s.firms.map((f) => (
                <li key={f.id} className="sel-firm" data-firm={f.id}>
                  <div className="sel-firm__row">
                    <span className="sel-firm__name">{f.name}</span>
                    <span className="sel-firm__ratio" data-ratio>
                      {t("admin.selections.firms.ratio", {
                        selected: tx.number(f.selected),
                        active: tx.number(f.active),
                      })}
                    </span>
                  </div>
                  <div className="sel-firm__row sel-firm__meta">
                    <span>{t("admin.selections.firms.cutoff", { time: tx.time(f.deadline) })}</span>
                    {f.closed ? (
                      <StatusPill tone="success" icon={<CheckIcon />}>
                        {t("admin.selections.status.closed")}
                      </StatusPill>
                    ) : (
                      <StatusPill tone="warning" icon={<ClockIcon />}>
                        {t("admin.selections.status.open")}
                      </StatusPill>
                    )}
                  </div>
                  <ProgressBar
                    label={f.name}
                    value={f.selected}
                    max={Math.max(f.active, 1)}
                    tone="success"
                    valueText={t("admin.selections.firms.bar", {
                      selected: tx.number(f.selected),
                      active: tx.number(f.active),
                    })}
                  />
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </>
  );
}
