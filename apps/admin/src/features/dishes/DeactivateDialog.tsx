import { Button, GlassPanel, StatusPill, useNarrow } from "@cma/ui";
import { useEffect, useId } from "react";
import type { Json } from "@cma/supabase";
import { useText } from "../../shared/useText.ts";
import { usageSummary, type FutureUsage } from "./logic.ts";

/** Dialog state: the upcoming usage rows, the option whose request is running, and the last error. */
export type Choice = { rows: FutureUsage[]; busy: "keep" | "remove" | null; error: string };

/**
 * Asks the admin what to do when a dish being deactivated is still on upcoming menus (#80, open question 24).
 * Lists the affected menu days (date, package, published or draft, locked, employee choices) and offers two
 * options: "Keep on menus" only deactivates the dish; "Remove from upcoming menus" also deletes its menu rows
 * and employee choices on unlocked days. Focus starts on the non-destructive option; closing saves nothing.
 */
export function DeactivateDialog({
  dishName,
  choice,
  onChoose,
  onClose,
}: {
  dishName: string;
  choice: Choice | null;
  onChoose: (remove: boolean) => void;
  onClose: () => void;
}) {
  const { t, text, lang } = useText();
  const narrow = useNarrow();
  const keepId = useId();
  const keepHint = useId();
  const removeHint = useId();
  const open = choice !== null;

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => document.getElementById(keepId)?.focus());
    return () => cancelAnimationFrame(id);
  }, [open, keepId]);

  const k = (key: string, o: Record<string, unknown> = {}) => t(`admin.dishes.deactivate.${key}`, o);
  const sum = choice ? usageSummary(choice.rows) : null;
  const busy = choice?.busy ?? null;
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`),
    );

  return (
    <GlassPanel
      open={open}
      onClose={onClose}
      title={k("title", { dish: dishName })}
      closeLabel={t("common.close")}
      variant={narrow ? "sheet" : "side"}
      className="dishes-deactivate"
      footer={
        choice ? (
          <>
            <Button
              id={keepId}
              aria-describedby={keepHint}
              aria-disabled={busy !== null || undefined}
              onClick={() => !busy && onChoose(false)}
            >
              {busy === "keep" ? k("working") : k("keep")}
            </Button>
            <Button
              variant="destructive"
              aria-describedby={removeHint}
              aria-disabled={busy !== null || undefined}
              onClick={() => !busy && onChoose(true)}
            >
              {busy === "remove" ? k("working") : k("remove")}
            </Button>
          </>
        ) : null
      }
    >
      {choice && sum ? (
        <div className="dishes-deactivate__body">
          <p className="dishes-deactivate__intro">
            {k("intro", { count: sum.rows, dish: dishName })}{" "}
            <strong>{k("selections", { count: sum.selections })}</strong>
          </p>
          <ul className="dishes-deactivate__days" aria-label={k("daysLabel")}>
            {choice.rows.map((r) => (
              <li key={`${r.package_id}-${r.day}`} className="dishes-deactivate__day">
                <span className="dishes-deactivate__when">
                  <span className="dishes-deactivate__date">{dayLabel(r.day)}</span>
                  <span className="dishes-deactivate__package">{text(r.package_name_i18n as Json)}</span>
                </span>
                <span className="dishes-deactivate__pills">
                  <StatusPill tone={r.published ? "success" : "neutral"}>
                    {k(r.published ? "published" : "draft")}
                  </StatusPill>
                  {r.locked ? <StatusPill tone="warning">{k("locked")}</StatusPill> : null}
                </span>
                <span className="dishes-deactivate__count">
                  {r.selections ? k("picked", { count: r.selections }) : k("noPicks")}
                </span>
              </li>
            ))}
          </ul>
          {sum.locked ? <p className="secondary dishes-deactivate__note">{k("lockedNote")}</p> : null}
          <dl className="dishes-deactivate__options">
            <dt>{k("keep")}</dt>
            <dd id={keepHint}>{k("keepHint")}</dd>
            <dt>{k("remove")}</dt>
            <dd id={removeHint}>
              {!sum.removable
                ? k("removeNone")
                : sum.removableSelections
                  ? k("removeHint", {
                      count: sum.removable,
                      selections: k("selectionsShort", { count: sum.removableSelections }),
                    })
                  : k("removeHintNoPicks", { count: sum.removable })}
            </dd>
          </dl>
          {choice.error ? (
            <p role="alert" className="dishes-failure">
              {choice.error}
            </p>
          ) : null}
        </div>
      ) : null}
    </GlassPanel>
  );
}
