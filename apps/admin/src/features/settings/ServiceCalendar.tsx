import { Button, IconButton, StatusPill, TextField } from "@cma/ui";
import { useEffect, useId, useState, type FormEvent } from "react";
import { loadCalendar, resetDay, setDayNote, setDayOpen } from "./api.ts";
import {
  addMonths,
  applyToggle,
  calendarCells,
  saveErrorKey,
  toggleChange,
  type CalendarDay,
  type Cell,
  type IsoDate,
  type Month,
  type ToggleChange,
} from "./calendar.ts";
import { ChevronLeft, ChevronRight } from "./icons.tsx";
import type { Text } from "./useText.ts";

type Data =
  { key: string; status: "loading" | "error" } | { key: string; status: "ready"; days: CalendarDay[] };

const NOTE_MAX = 60;

const withoutKey = <T,>(o: Record<string, T>, key: string) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

/**
 * Aylık servis takvimi (#19). Güne dokununca açılır/kapanır; istek hemen gider, hata olursa gün eski
 * hâline döner. Varsayılandan farklı günler vurgulu; not ve "varsayılana döndür" istisnalar listesinde.
 */
export function ServiceCalendar({
  tx,
  month,
  onMonth,
  workdays,
  today,
  onChanged,
}: {
  tx: Text;
  month: Month;
  onMonth: (m: Month) => void;
  /** Kayıtlı varsayılan iş günleri (vurgu ve "varsayılana dön" kararı) */
  workdays: readonly number[];
  today: IsoDate;
  /** Kayıt değişti (değişiklik kaydı yenilensin) */
  onChanged: () => void;
}) {
  const { t } = tx;
  const ids = useId();
  // İş günleri değişince takvim yeniden yüklenir (açık/kapalı sunucuda hesaplanır)
  const key = `${month}|${workdays.join(",")}`;
  const [data, setData] = useState<Data>({ key, status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<ReadonlySet<IsoDate>>(new Set());
  const [notes, setNotes] = useState<Record<IsoDate, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadCalendar(key.split("|")[0]!)
      .then((days) => !cancelled && setData({ key, status: "ready", days }))
      .catch(() => !cancelled && setData({ key, status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  const current: Data = data.key === key ? data : { key, status: "loading" };
  const days = current.status === "ready" ? current.days : [];
  const cal = calendarCells(days, workdays, today);

  const setDays = (change: (days: CalendarDay[]) => CalendarDay[]) =>
    setData((d) => (d.status === "ready" ? { ...d, days: change(d.days) } : d));
  const busy = (day: IsoDate, on: boolean) =>
    setPending((p) => {
      const next = new Set(p);
      if (on) next.add(day);
      else next.delete(day);
      return next;
    });

  async function apply(cell: Cell, change: ToggleChange) {
    const before = days.find((d) => d.day === cell.day);
    if (!before || pending.has(cell.day)) return;
    const date = tx.longDate(cell.day);
    setMessage("");
    setError("");
    setDays((ds) => applyToggle(ds, cell.day, change, workdays));
    busy(cell.day, true);
    try {
      if (change.kind === "delete") await resetDay(cell.day);
      else await setDayOpen(cell.day, change.is_open);
      setNotes((n) => withoutKey(n, cell.day));
      setMessage(
        change.kind === "delete"
          ? t("admin.settings.calendar.reset", {
              date,
              state: t(`admin.settings.calendar.${cell.defaultOpen ? "open" : "closed"}`),
            })
          : t(`admin.settings.calendar.${change.is_open ? "opened" : "closedDone"}`, { date }),
      );
      onChanged();
    } catch (err) {
      setDays((ds) => ds.map((d) => (d.day === cell.day ? before : d)));
      setError(t(saveErrorKey(err), { date }));
    } finally {
      busy(cell.day, false);
    }
  }

  async function saveNote(e: FormEvent, cell: Cell) {
    e.preventDefault();
    const note = (notes[cell.day] ?? cell.note ?? "").trim().slice(0, NOTE_MAX) || null;
    setMessage("");
    setError("");
    try {
      await setDayNote(cell.day, note);
      setDays((ds) => ds.map((d) => (d.day === cell.day ? { ...d, note } : d)));
      setNotes((n) => withoutKey(n, cell.day));
      setMessage(t("admin.settings.calendar.noteSaved", { date: tx.longDate(cell.day) }));
      onChanged();
    } catch {
      setError(t("admin.settings.calendar.noteError"));
    }
  }

  const monthLabel = tx.month(month);
  const pastHint = `${ids}-past`;

  return (
    <>
      <div className="set-card-head">
        <div>
          <h2 id={`${ids}-title`} className="set-card-title">
            {t("admin.settings.calendar.title")}
          </h2>
          <p className="secondary set-card-intro">{t("admin.settings.calendar.intro")}</p>
        </div>
        <div className="set-month" role="group" aria-label={t("admin.settings.calendar.month")}>
          <IconButton
            label={t("admin.settings.calendar.prev")}
            icon={<ChevronLeft />}
            variant="plain"
            onClick={() => onMonth(addMonths(month, -1))}
          />
          <span className="set-month__label" aria-live="polite">
            <span className="visually-hidden">
              {t("admin.settings.calendar.current", { month: monthLabel })}
            </span>
            <span aria-hidden="true">{monthLabel}</span>
          </span>
          <IconButton
            label={t("admin.settings.calendar.next")}
            icon={<ChevronRight />}
            variant="plain"
            onClick={() => onMonth(addMonths(month, 1))}
          />
        </div>
      </div>

      <p role="status" className="set-status">
        {message}
      </p>
      <p role="alert" className="set-error">
        {error}
      </p>

      {current.status === "loading" ? (
        <p className="admin-loading" role="status">
          {t("common.loading")}
        </p>
      ) : current.status === "error" ? (
        <div className="set-inline-error">
          <p role="alert">{t("admin.settings.calendar.loadError")}</p>
          <Button onClick={() => setAttempt((n) => n + 1)}>{t("common.retry")}</Button>
        </div>
      ) : (
        <>
          <div className="set-grid">
            {[1, 2, 3, 4, 5, 6, 7].map((dow) => (
              <span key={dow} className="set-grid__dow" aria-hidden="true">
                {tx.weekdayShort(dow)}
              </span>
            ))}
            {Array.from({ length: cal.leading }, (_, i) => (
              <span key={`b${i}`} aria-hidden="true" />
            ))}
            {cal.cells.map((c) => {
              const state = t(`admin.settings.calendar.${c.open ? "open" : "closed"}`);
              const tag = c.note ?? (c.differs || !c.open ? state : "");
              const descId = `${ids}-d${c.date}`;
              const desc = [
                state,
                c.note,
                c.differs ? t("admin.settings.calendar.dayDiffers") : null,
                c.today ? t("admin.settings.calendar.today") : null,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <button
                  key={c.day}
                  type="button"
                  className={[
                    "set-day",
                    c.open ? "set-day--open" : "set-day--closed",
                    c.differs && "set-day--differs",
                    c.today && "set-day--today",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={c.open}
                  aria-current={c.today ? "date" : undefined}
                  aria-describedby={c.past ? `${descId} ${pastHint}` : descId}
                  aria-busy={pending.has(c.day) || undefined}
                  disabled={c.past}
                  data-differs={c.differs || undefined}
                  onClick={() =>
                    void apply(
                      c,
                      toggleChange(
                        days.find((d) => d.day === c.day)!,
                        workdays,
                      ),
                    )
                  }
                >
                  <span className="set-day__num" aria-hidden="true">
                    {c.date}
                  </span>
                  <span className="set-day__tag" aria-hidden="true">
                    {tag}
                  </span>
                  <span className="visually-hidden">{tx.longDate(c.day)}</span>
                  <span id={descId} hidden>
                    {desc}
                  </span>
                </button>
              );
            })}
          </div>
          <p id={pastHint} hidden>
            {t("admin.settings.calendar.past")}
          </p>

          <ul className="set-legend" aria-hidden="true">
            <li>
              <span className="set-legend__swatch set-legend__swatch--open" />
              {t("admin.settings.calendar.open")}
            </li>
            <li>
              <span className="set-legend__swatch set-legend__swatch--closed" />
              {t("admin.settings.calendar.closed")}
            </li>
            <li>
              <span className="set-legend__swatch set-legend__swatch--differs" />
              {t("admin.settings.calendar.differs")}
            </li>
          </ul>

          <section className="set-overrides" aria-labelledby={`${ids}-ovr`}>
            <h3 id={`${ids}-ovr`} className="set-subtitle">
              {t("admin.settings.calendar.overrides")}
            </h3>
            <p className="secondary set-note">{t("admin.settings.calendar.noteHint")}</p>
            {cal.overrides.length ? (
              <ul className="set-ovr-list">
                {cal.overrides.map((c) => {
                  const date = tx.longDate(c.day);
                  return (
                    <li key={c.day} className="set-ovr">
                      <div className="set-ovr__head">
                        <span className="set-ovr__date">{date}</span>
                        <StatusPill tone={c.open ? "success" : "neutral"}>
                          {t(`admin.settings.calendar.${c.open ? "open" : "closed"}`)}
                        </StatusPill>
                      </div>
                      <form className="set-ovr__note" onSubmit={(e) => void saveNote(e, c)}>
                        <TextField
                          label={t("admin.settings.calendar.noteLabel", { date })}
                          value={notes[c.day] ?? c.note ?? ""}
                          maxLength={NOTE_MAX}
                          onChange={(e) => {
                            const v = e.currentTarget.value;
                            setNotes((n) => ({ ...n, [c.day]: v }));
                          }}
                        />
                        <Button
                          type="submit"
                          aria-label={t("admin.settings.calendar.noteSaveLabel", { date })}
                        >
                          {t("admin.settings.calendar.noteSave")}
                        </Button>
                      </form>
                      <Button
                        variant="plain"
                        className="set-ovr__reset"
                        disabled={c.past || pending.has(c.day)}
                        aria-label={t("admin.settings.calendar.toDefaultLabel", { date })}
                        onClick={() => void apply(c, { kind: "delete" })}
                      >
                        {t("admin.settings.calendar.toDefault")}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="secondary">{t("admin.settings.calendar.noOverrides")}</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
