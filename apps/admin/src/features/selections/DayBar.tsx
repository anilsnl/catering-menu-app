import { IconButton } from "@cma/ui";
import type { ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { addDays, relativeDay } from "./day.ts";
import { ChevronLeft, ChevronRight } from "./icons.tsx";
import type { IsoDate } from "./types.ts";
import type { Text } from "./useText.ts";

/** Gün seçici: ‹ gün › ve takvim. Gün adreste (`?gun=`), sekmeler arasında korunur. */
export function DayBar({
  tx,
  day,
  today,
  onDay,
  children,
}: {
  tx: Text;
  day: IsoDate;
  today: IsoDate;
  onDay: (day: IsoDate) => void;
  children?: ReactNode;
}) {
  const { t } = tx;
  const rel = relativeDay(day, today);
  return (
    <section className="sel-daybar glass" aria-label={t("admin.selections.day.label")}>
      <div className="sel-day">
        <IconButton
          label={t("admin.selections.day.prev")}
          icon={<ChevronLeft />}
          onClick={() => onDay(addDays(day, -1))}
        />
        <div className="sel-day__text">
          <span className="sel-day__long">{tx.longDate(day)}</span>
          {rel ? <span className="sel-day__rel">{t(`admin.selections.day.${rel}`)}</span> : null}
        </div>
        <IconButton
          label={t("admin.selections.day.next")}
          icon={<ChevronRight />}
          onClick={() => onDay(addDays(day, 1))}
        />
        <label className="sel-day__pick">
          <span className="visually-hidden">{t("admin.selections.day.pick")}</span>
          <input
            type="date"
            value={day}
            required
            onChange={(e) => {
              if (e.currentTarget.value) onDay(e.currentTarget.value);
            }}
          />
        </label>
        {day !== today ? (
          <button type="button" className="sel-day__today" onClick={() => onDay(today)}>
            {t("admin.selections.day.goToday")}
          </button>
        ) : null}
      </div>
      {children ? <div className="sel-daybar__status">{children}</div> : null}
    </section>
  );
}

/** Başlıktaki "Özet | Çıktılar" geçişi (tasarım: AdminDokum). Gün parametresi korunur. */
export function Tabs({ tx, base }: { tx: Text; base: string }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const day = params.get("gun");
  const q = day ? `?gun=${day}` : "";
  const outputs = pathname.startsWith(`${base}/ciktilar`);
  const items = [
    { to: base, label: tx.t("admin.selections.tabs.summary"), current: !outputs },
    { to: `${base}/ciktilar`, label: tx.t("admin.selections.tabs.outputs"), current: outputs },
  ];
  return (
    <nav className="sel-tabs" aria-label={tx.t("admin.selections.tabs.label")}>
      {items.map((i) => (
        <Link
          key={i.to}
          to={`${i.to}${q}`}
          className="sel-tabs__item"
          aria-current={i.current ? "page" : undefined}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
