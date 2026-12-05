import { imageSrcSet, imageUrl } from "@cma/supabase/images";
import { DishImage, StatusPill } from "@cma/ui";
import tenant from "virtual:tenant";
import { TAGS, type DishRow } from "./logic.ts";
import { useText } from "../../shared/useText.ts";

export function dishImageProps(key: string | null, sizes: string, size: 400 | 800 = 400) {
  return key
    ? {
        src: imageUrl(tenant.supabase.url, "dishes", key, size),
        srcSet: imageSrcSet(tenant.supabase.url, "dishes", key),
        sizes,
      }
    : {};
}

/** Etiket rozeti: kısa harf görünür, tam ad ekran okuyucuya okunur. */
function TagBadges({ tags }: { tags: readonly string[] }) {
  const { t } = useText();
  const shown = TAGS.filter((tag) => tags.includes(tag));
  if (!shown.length) return null;
  return (
    <span className="dishes-tags">
      {shown.map((tag) => {
        const label = t(`menu.tags.${tag}`);
        return (
          <span key={tag} className={`dishes-tag dishes-tag--${tag}`} title={label}>
            <span aria-hidden="true">{t(`admin.dishes.tagShort.${tag}`)}</span>
            <span className="visually-hidden">{label}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Fotoğraflı yemek kartı; tamamı düzenleme panelini açan düğmedir. */
export function DishCard({
  dish,
  categoryName,
  lastUsed,
  onOpen,
}: {
  dish: DishRow;
  categoryName: string;
  /** Biçimlenmiş "son menü" metni */
  lastUsed: string;
  onOpen: () => void;
}) {
  const { t, text } = useText();
  return (
    <li className="dishes-card" data-inactive={dish.is_active ? undefined : ""}>
      <button type="button" className="dishes-card__button glass" data-dish-id={dish.id} onClick={onOpen}>
        <span className="dishes-card__photo">
          <DishImage
            alt=""
            size="fill"
            {...dishImageProps(dish.image_path, "(max-width: 720px) 50vw, 240px")}
          />
        </span>
        <span className="dishes-card__body">
          <span className="dishes-card__title">
            <span className="dishes-card__name">{text(dish.name_i18n)}</span>
            <TagBadges tags={dish.tags} />
          </span>
          <span className="dishes-card__meta">
            {categoryName} · {lastUsed}
          </span>
          {dish.is_active ? null : (
            <StatusPill tone="neutral" className="dishes-card__status">
              {t("admin.dishes.inactive")}
            </StatusPill>
          )}
        </span>
      </button>
    </li>
  );
}
