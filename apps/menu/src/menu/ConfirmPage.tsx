import { DishImage, GlassCard, ListRow, StatusPill } from "@cma/ui";
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import { dayDate, isOpenForSelection, pickedCount, selectionFor, visibleDays } from "../week.ts";
import { dishImage } from "./DishCard.tsx";
import { useNow } from "./useNow.ts";
import { useText } from "./useText.ts";
import { useWeek } from "./WeekProvider.tsx";

/** Onay (#22): seçilen yemeklerin özeti ve değişiklik için kalan süre. Seçimler zaten kaydedilmiştir. */
export function ConfirmPage() {
  const { state } = useWeek();
  const { t, text, fmt } = useText();
  const now = useNow();
  const [params] = useSearchParams();

  useEffect(() => {
    document.title = `${t("menu.confirm.title")} · ${tenant.name}`;
  }, [t]);

  if (state.status !== "ready")
    return (
      <p className="menu-loading" role="status">
        {t("common.loading")}
      </p>
    );
  const { week } = state;
  const day = visibleDays(week).find((d) => d.day === params.get("gun"));
  const back = `..?gun=${day?.day ?? ""}`;

  if (!day || pickedCount(day, week.categories) < week.categories.length) {
    return (
      <GlassCard className="menu-card" padding="lg">
        <p>{t("menu.confirm.incomplete")}</p>
        <Link className="cma-btn cma-btn--secondary cma-btn--md" to={back}>
          {t("menu.confirm.change")}
        </Link>
      </GlassCard>
    );
  }

  return (
    <div className="menu-confirm">
      <div className="menu-confirm__hero">
        <span className="menu-confirm__check" aria-hidden="true">
          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.5 10 17l9-10" />
          </svg>
        </span>
        <h1 className="menu-title">{t("menu.confirm.title")}</h1>
        <p className="secondary">{t("menu.confirm.saved", { day: fmt.dayLabel(dayDate(day.day)) })}</p>
      </div>
      <GlassCard padding="none">
        {week.categories.map((c) => {
          const dish = day.items.find(
            (i) => i.category_id === c.id && i.dish.id === selectionFor(day, c.id),
          )?.dish;
          return dish ? (
            <ListRow
              key={c.id}
              leading={<DishImage alt="" size="sm" {...dishImage(dish, "40px")} />}
              title={text(dish.name_i18n)}
              subtitle={text(c.name_i18n)}
            />
          ) : null;
        })}
      </GlassCard>
      {isOpenForSelection(day, now) ? (
        <StatusPill tone="warning">
          {t("menu.confirm.until", { time: fmt.time(new Date(day.deadline)) })}
        </StatusPill>
      ) : null}
      <div className="menu-confirm__actions">
        <Link className="cma-btn cma-btn--secondary cma-btn--lg cma-btn--block" to={back}>
          {t("menu.confirm.change")}
        </Link>
        <Link className="cma-btn cma-btn--plain cma-btn--md" to="..">
          {t("menu.confirm.week")}
        </Link>
      </div>
    </div>
  );
}
