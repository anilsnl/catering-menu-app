import { imageSrcSet, imageUrl } from "@cma/supabase/images";
import { DishImage } from "@cma/ui";
import { Link } from "react-router-dom";
import tenant from "virtual:tenant";
import type { WeekDay } from "../week.ts";
import { useText } from "./useText.ts";

type Dish = WeekDay["items"][number]["dish"];

/** Etiketler (vejetaryen…) yoksa açıklama: kartın ikinci satırı. */
export function useDishSubtitle() {
  const { t, text } = useText();
  return (dish: Dish) =>
    dish.tags.length
      ? dish.tags.map((tag) => t(`menu.tags.${tag}`, { defaultValue: tag })).join(" · ")
      : text(dish.description_i18n);
}

export function dishImage(dish: Dish, sizes: string) {
  return dish.image_path
    ? {
        src: imageUrl(tenant.supabase.url, "dishes", dish.image_path, 400),
        srcSet: imageSrcSet(tenant.supabase.url, "dishes", dish.image_path),
        sizes,
      }
    : {};
}

/**
 * Yatay kaydırılan büyük fotoğraflı kart. Kartın tamamı seçim düğmesi (aria-pressed);
 * "i" ayrı bir bağlantıdır ve detay sayfasını açar.
 */
export function DishCard({
  dish,
  selected,
  disabled,
  onSelect,
  detailHref,
}: {
  dish: Dish;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  detailHref: string;
}) {
  const { t, text } = useText();
  const subtitle = useDishSubtitle();
  const name = text(dish.name_i18n);
  return (
    <li className="menu-dish" data-selected={selected || undefined}>
      {/* Ad görünen metnin tamamı (WCAG 2.5.3, sesli kontrol): "Mercimek çorbası Vejetaryen" */}
      <button
        type="button"
        className="menu-dish__pick"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onSelect}
      >
        <span className="menu-dish__photo">
          <DishImage alt="" size="fill" {...dishImage(dish, "200px")} />
        </span>
        <span className="menu-dish__text">
          <span className="menu-dish__name">{name}</span>
          <span className="menu-dish__sub">{subtitle(dish)}</span>
        </span>
      </button>
      {selected ? (
        <span className="menu-dish__check" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          >
            <path d="M5 12.5 10 17l9-10" />
          </svg>
        </span>
      ) : null}
      <Link
        className="menu-dish__info"
        to={detailHref}
        state={{ detail: true }}
        aria-label={t("menu.week.details", { dish: name })}
      >
        i
      </Link>
    </li>
  );
}
