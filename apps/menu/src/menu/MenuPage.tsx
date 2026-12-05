import { Avatar, Button, DishImage, FloatingBar, GlassCard, SegmentedControl, StatusPill } from "@cma/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import {
  dayDate,
  defaultDay,
  isOpenForSelection,
  pickedCount,
  remaining,
  selectionFor,
  tenantToday,
  visibleDays,
} from "../week.ts";
import { CateringBrand, FirmBadge } from "../components/Brand.tsx";
import { AccountSheet } from "./AccountSheet.tsx";
import { DishCard, dishImage } from "./DishCard.tsx";
import { DishDetail } from "./DishDetail.tsx";
import { selectErrorKey } from "./selectError.ts";
import { useNow } from "./useNow.ts";
import { useText } from "./useText.ts";
import { useWeek } from "./WeekProvider.tsx";

function ClockIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** Runs `run` once after it is rendered, for a reaction to a state the page can only detect while rendering. */
function OnMount({ run }: { run: () => void }) {
  const latest = useRef(run);
  useEffect(() => latest.current(), []);
  return null;
}

/** Günlük seçim ekranı (#21) ve yemek detayı (#22, `?yemek=`). */
export function MenuPage() {
  const { state, session, error, checking, select, reload } = useWeek();
  const { t, text, fmt, weekdayShort, weekdayLong } = useText();
  const now = useNow();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [accountOpen, setAccountOpen] = useState(false);
  /**
   * The dish whose sheet made the last choice. While that sheet is open, the choice's error and "checking" status are
   * shown inside it, because the page behind the modal is inert (#119); once it closes they show on the page.
   */
  const [sheetChoice, setSheetChoice] = useState<{ dishId: string; categoryId: number } | null>(null);
  /** Element to focus once `?yemek=` is gone and the sheet's opener no longer exists. */
  const focusAfterDetail = useRef<string | null>(null);
  const today = tenantToday(now, tenant.timezone);

  useEffect(() => {
    const id = focusAfterDetail.current;
    if (!id || params.has("yemek")) return;
    focusAfterDetail.current = null;
    const target = document.getElementById(id) ?? document.querySelector<HTMLElement>("h1");
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus();
  }, [params]);

  useEffect(() => {
    document.title = `${t("menu.week.today")} · ${tenant.name}`;
  }, [t]);

  if (state.status === "loading")
    return (
      <p className="menu-loading" role="status">
        {t("common.loading")}
      </p>
    );
  if (state.status === "error") {
    return (
      <GlassCard className="menu-card menu-card--center" padding="lg">
        <p role="alert">{t("menu.firm.loadError")}</p>
        <Button onClick={reload}>{t("common.retry")}</Button>
      </GlassCard>
    );
  }
  if (state.status !== "ready") return null;

  const { week } = state;
  const days = visibleDays(week);
  const hasMenu = days.some((d) => d.items.length > 0);
  const dayKey = params.get("gun") ?? defaultDay(week, today, now);
  const day = days.find((d) => d.day === dayKey) ?? days[0];

  const header = (
    <header className="menu-header">
      <div className="cb-row">
        <CateringBrand />
        <FirmBadge firm={session.firm} />
      </div>
      <div className="menu-header__top">
        <div>
          {day ? <p className="menu-header__eyebrow">{fmt.dayLabel(dayDate(day.day))}</p> : null}
          <h1 className="menu-title">
            {!day || day.day === today ? t("menu.week.today") : weekdayLong(dayDate(day.day))}
          </h1>
        </div>
        <button
          type="button"
          className="menu-avatar"
          aria-label={t("menu.week.account", { name: session.firstName })}
          onClick={() => setAccountOpen(true)}
        >
          <Avatar name={session.firstName} />
        </button>
      </div>
      {days.length > 1 && day ? (
        <SegmentedControl
          label={t("menu.week.days")}
          layout="fill"
          value={day.day}
          onChange={(d) => setParams({ gun: d }, { replace: true })}
          options={days.map((d) => ({
            value: d.day,
            label: (
              <span className="menu-day">
                <span>{weekdayShort(dayDate(d.day))}</span>
                <strong>{dayDate(d.day).getUTCDate()}</strong>
              </span>
            ),
            ariaLabel: fmt.dayLabel(dayDate(d.day)),
          }))}
        />
      ) : null}
    </header>
  );

  if (!hasMenu || !day) {
    return (
      <>
        {header}
        <GlassCard className="menu-card" padding="lg">
          <p className="secondary">{t("menu.week.noMenu")}</p>
        </GlassCard>
        <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
      </>
    );
  }

  const open = isOpenForSelection(day, now);
  const left = remaining(day.deadline, now);
  const deadlineTime = fmt.time(new Date(day.deadline));
  const total = week.categories.length;
  const picked = pickedCount(day, week.categories);
  const pickedDishes = week.categories
    .map((c) => day.items.find((i) => i.category_id === c.id && i.dish.id === selectionFor(day, c.id))?.dish)
    .filter((d) => d !== undefined);

  const detailId = params.get("yemek");
  const detailCategory = detailId
    ? week.categories.find((c) => day.items.some((i) => i.category_id === c.id && i.dish.id === detailId))
    : undefined;
  const closeDetail = () => {
    if ((location.state as { detail?: boolean } | null)?.detail) navigate(-1);
    else setParams({ gun: day.day }, { replace: true });
  };
  const resultInSheet = detailId !== null && detailCategory !== undefined && sheetChoice?.dishId === detailId;
  // `?yemek=` names a dish that is not (or no longer) on this day: a stale link, or the refetch after a rejected
  // choice removed it while its sheet was open. Drop the parameter. In the second case the sheet's opener is gone
  // too: the error now shows on the page, so focus the dish's category (or the page heading) instead of <body>.
  const detailGone = () => {
    if (sheetChoice?.dishId === detailId && error)
      focusAfterDetail.current = `kategori-${sheetChoice.categoryId}`;
    closeDetail();
  };

  return (
    <>
      {header}
      <div className="menu-banner">
        {open ? (
          <StatusPill tone="warning" icon={<ClockIcon />}>
            {t("menu.week.closesIn", {
              time: deadlineTime,
              left: left.hours
                ? t("menu.week.left.hm", { h: left.hours, m: left.minutes })
                : t("menu.week.left.m", { m: left.minutes }),
            })}
          </StatusPill>
        ) : (
          <StatusPill tone="neutral" icon={<ClockIcon />}>
            {t("menu.week.closed")}
          </StatusPill>
        )}
      </div>

      {/* Always mounted; empty while an open dish sheet shows the result of its own choice. */}
      <div className="menu-live" role="alert">
        {error && !resultInSheet ? t(selectErrorKey(error)) : null}
      </div>
      <p className="menu-live menu-live--neutral" role="status">
        {checking && !resultInSheet ? t("menu.weekRefresh.checking") : null}
      </p>

      {day.items.length === 0 ? (
        <GlassCard className="menu-card" padding="lg">
          <p className="secondary">{t("menu.week.noDayMenu")}</p>
        </GlassCard>
      ) : (
        week.categories.map((c) => {
          const items = day.items.filter((i) => i.category_id === c.id);
          if (!items.length) return null;
          const chosen = selectionFor(day, c.id);
          const headingId = `kategori-${c.id}`;
          return (
            <section key={c.id} className="menu-category" aria-labelledby={headingId}>
              <div className="menu-category__head">
                <h2 id={headingId}>{text(c.name_i18n)}</h2>
                {open ? (
                  <span
                    className={
                      chosen ? "menu-category__hint menu-category__hint--done" : "menu-category__hint"
                    }
                  >
                    {chosen ? t("menu.week.picked") : t("menu.week.pick")}
                  </span>
                ) : null}
              </div>
              <ul className="menu-dishes">
                {items.map(({ dish }) => (
                  <DishCard
                    key={dish.id}
                    dish={dish}
                    selected={chosen === dish.id}
                    disabled={!open}
                    onSelect={() => {
                      setSheetChoice(null);
                      void select(day.day, c.id, dish.id);
                    }}
                    detailHref={`?gun=${day.day}&yemek=${dish.id}`}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}

      <FloatingBar className="menu-bar">
        <span className="menu-bar__thumbs" aria-hidden="true">
          {week.categories.map((c, i) => {
            const d = pickedDishes.find((p) => p.id === selectionFor(day, c.id));
            return d ? (
              <DishImage
                key={c.id}
                alt=""
                size="sm"
                shape="circle"
                className="menu-bar__thumb"
                {...dishImage(d, "40px")}
              />
            ) : (
              <span key={`bos-${i}`} className="menu-bar__thumb menu-bar__thumb--empty" />
            );
          })}
        </span>
        <span className="menu-bar__count" role="status">
          {t("menu.week.count", { n: picked, total })}
        </span>
        {open && picked === total ? (
          <Link className="cma-btn cma-btn--primary cma-btn--md" to={`onay?gun=${day.day}`}>
            {t("menu.week.confirm")}
          </Link>
        ) : (
          <Button variant="primary" disabled>
            {t("menu.week.confirm")}
          </Button>
        )}
      </FloatingBar>

      {detailId && detailCategory ? (
        <DishDetail
          day={day}
          category={detailCategory}
          dishId={detailId}
          now={now}
          onShow={(id) => setParams({ gun: day.day, yemek: id }, { replace: true, state: location.state })}
          onChoose={(id) => {
            setSheetChoice({ dishId: id, categoryId: detailCategory.id });
            return select(day.day, detailCategory.id, id);
          }}
          error={resultInSheet ? error : null}
          checking={resultInSheet && checking}
          onClose={closeDetail}
        />
      ) : detailId ? (
        <OnMount run={detailGone} />
      ) : null}
      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
    </>
  );
}
