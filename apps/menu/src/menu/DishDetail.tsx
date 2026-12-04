import { Button, DishImage, GlassPanel, StatusPill } from "@cma/ui";
import { useState } from "react";
import type { Category, WeekDay } from "../week.ts";
import { isOpenForSelection, selectionFor } from "../week.ts";
import { dishImage } from "./DishCard.tsx";
import { useText } from "./useText.ts";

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
  onClose,
}: {
  day: WeekDay;
  category: Category;
  dishId: string;
  now: Date;
  onShow: (dishId: string) => void;
  onChoose: (dishId: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t, text } = useText();
  const [busy, setBusy] = useState(false);
  const options = day.items.filter((i) => i.category_id === category.id).map((i) => i.dish);
  const index = options.findIndex((d) => d.id === dishId);
  const dish = options[index];
  if (!dish) return null;
  const name = text(dish.name_i18n);
  const chosen = selectionFor(day, category.id) === dish.id;
  const open = isOpenForSelection(day, now);

  async function choose() {
    setBusy(true);
    const ok = await onChoose(dish!.id);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <GlassPanel
      open
      onClose={onClose}
      variant="sheet"
      title={name}
      closeLabel={t("menu.detail.back")}
      footer={
        <Button
          variant="primary"
          size="lg"
          block
          disabled={!open || chosen || busy}
          onClick={() => void choose()}
        >
          {chosen ? t("menu.detail.chosen") : t("menu.detail.choose")}
        </Button>
      }
    >
      <DishImage alt={t("menu.detail.photo", { dish: name })} size="fill" {...dishImage(dish, "100vw")} />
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
