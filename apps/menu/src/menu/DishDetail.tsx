import { Button, DishImage, GlassPanel, StatusPill } from "@cma/ui";
import { useEffect, useId, useRef, useState } from "react";
import type { Category, WeekDay } from "../week.ts";
import { isOpenForSelection, selectionFor } from "../week.ts";
import { dishImage } from "./DishCard.tsx";
import { useText } from "./useText.ts";
import { selectErrorKey } from "./selectError.ts";
import type { SelectError } from "./WeekProvider.tsx";

/**
 * Rendered width of the photo: the sheet is at most 640 px wide above 720 px and full width below, minus the
 * panel body's 20 px side padding (`--space-5`). Keeps phones from downloading the largest image.
 */
const PHOTO_SIZES = "(min-width: 721px) 600px, calc(100vw - 40px)";

/**
 * Yemek detayı (alt sayfa): büyük fotoğraf, açıklama, etiket ve alerjenler, aynı kategorideki diğer
 * seçenekler ve "Bunu seç". Seçim kaydedilince kapanır ve seçim ekranına dönülür.
 */
export function DishDetail({
  day,
  category,
  dishId,
  now,
  onShow,
  onChoose,
  error,
  checking,
  onClose,
}: {
  day: WeekDay;
  category: Category;
  dishId: string;
  now: Date;
  onShow: (dishId: string) => void;
  /** Resolves to whether the choice was saved. */
  onChoose: (dishId: string) => Promise<boolean>;
  /** Result of the last choice made in this sheet: why it was not saved, shown and announced next to the button. */
  error: SelectError | null;
  /** The last choice's answer was lost and the week is being re-read to find out whether it was saved. */
  checking: boolean;
  onClose: () => void;
}) {
  const { t, text } = useText();
  const [busy, setBusy] = useState(false);
  const errorId = useId();
  const statusId = useId();
  const noteId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownDish = useRef(dishId);

  // Another option replaces the content in place and removes the button that was pressed: move focus to the new
  // title so it is announced instead of falling to <body> (WCAG 2.4.3).
  useEffect(() => {
    if (shownDish.current === dishId) return;
    shownDish.current = dishId;
    titleRef.current?.focus();
  }, [dishId]);

  const options = day.items.filter((i) => i.category_id === category.id).map((i) => i.dish);
  const index = options.findIndex((d) => d.id === dishId);
  const dish = options[index];
  if (!dish) return null;
  const name = text(dish.name_i18n);
  const chosen = selectionFor(day, category.id) === dish.id;
  const open = isOpenForSelection(day, now);
  // While saving or checking, the optimistic choice already marks the dish as chosen; say so only once it is saved.
  const pending = busy || checking;
  const inactive = !open || chosen || pending;

  async function choose() {
    setBusy(true);
    const saved = await onChoose(dish!.id);
    // Saved: the screen closes the sheet and GlassPanel returns focus to the control that opened it.
    if (saved) return onClose();
    setBusy(false);
  }

  return (
    <GlassPanel
      open
      onClose={onClose}
      variant="sheet"
      title={name}
      titleRef={titleRef}
      closeLabel={t("menu.detail.back")}
      footer={
        <div className="menu-detail__action">
          {/* Always mounted so that the message is announced when it appears. */}
          <p id={errorId} className="menu-detail__error" role="alert">
            {error ? t(selectErrorKey(error)) : null}
          </p>
          <p id={statusId} className="menu-detail__note" role="status">
            {checking ? t("menu.weekRefresh.checking") : null}
          </p>
          {/* Why the button is inactive when nothing failed: the day's selection has closed. */}
          {!open && !error && !checking ? (
            <p id={noteId} className="menu-detail__note">
              {t("menu.week.closed")}
            </p>
          ) : null}
          {/* `aria-disabled`, never `disabled`: the button flips state under the user's finger (optimistic
              choice while saving, the cutoff passing while the sheet is open), and a disabled button would drop
              focus to <body>. */}
          <Button
            variant="primary"
            size="lg"
            block
            aria-disabled={inactive || undefined}
            aria-describedby={error ? errorId : checking ? statusId : !open ? noteId : undefined}
            onClick={() => void choose()}
          >
            {chosen && !pending ? t("menu.detail.chosen") : t("menu.detail.choose")}
          </Button>
        </div>
      }
    >
      <DishImage
        alt={t("menu.detail.photo", { dish: name })}
        size="fill"
        className="menu-detail__photo"
        {...dishImage(dish, PHOTO_SIZES)}
      />
      <p className="menu-detail__position">
        {t("menu.detail.position", {
          category: text(category.name_i18n),
          index: index + 1,
          total: options.length,
        })}
      </p>
      {text(dish.description_i18n) ? (
        <p className="menu-detail__description">{text(dish.description_i18n)}</p>
      ) : null}
      {dish.tags.length + dish.allergens.length > 0 ? (
        <ul className="menu-detail__pills" aria-label={t("menu.detail.info")}>
          {dish.tags.map((tag) => (
            <li key={tag}>
              <StatusPill tone="success">{t(`menu.tags.${tag}`, { defaultValue: tag })}</StatusPill>
            </li>
          ))}
          {dish.allergens.map((a) => (
            <li key={a}>
              <StatusPill tone="warning">{t(`menu.allergens.${a}`, { defaultValue: a })}</StatusPill>
            </li>
          ))}
        </ul>
      ) : null}
      {options.length > 1 ? (
        <section className="menu-detail__others" aria-labelledby="menu-detail-others">
          <h3 id="menu-detail-others" className="menu-detail__others-title">
            {t("menu.detail.others")}
          </h3>
          <ul>
            {options
              .filter((d) => d.id !== dish.id)
              .map((d) => (
                <li key={d.id}>
                  <button type="button" className="menu-detail__other" onClick={() => onShow(d.id)}>
                    <DishImage alt="" size="sm" shape="circle" {...dishImage(d, "40px")} />
                    <span>{text(d.name_i18n)}</span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </GlassPanel>
  );
}
