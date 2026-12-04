import { DishImage, IconButton, StatusPill } from "@cma/ui";
import { imageUrl } from "@cma/supabase/images";
import { useId } from "react";
import tenant from "virtual:tenant";
import type { Category, Dish, MenuItem } from "./api.ts";
import { MoreIcon, PlusIcon } from "./icons.tsx";
import { groupOf, moveTargets } from "./order.ts";
import type { Text } from "./useText.ts";
import type { IsoDate } from "./week.ts";

/** Küçük yemek görseli; anahtar geçersizse tabak yer tutucusu. */
export function dishThumb(dish: Pick<Dish, "image_path">): string | null {
  if (!dish.image_path) return null;
  try {
    return imageUrl(tenant.supabase.url, "dishes", dish.image_path, 400);
  } catch {
    return null;
  }
}

export function DishTags({ tags, tx }: { tags: string[]; tx: Text }) {
  const known = tags.filter((tag) => ["vegetarian", "vegan", "gluten_free", "spicy"].includes(tag));
  if (known.length === 0) return null;
  return (
    <span className="wm-tags">
      {known.map((tag) => (
        <span key={tag} className={`wm-tag wm-tag--${tag}`} title={tx.t(`menu.tags.${tag}`)}>
          <span aria-hidden="true">{tx.t(`admin.weeklyMenu.tagShort.${tag}`)}</span>
          <span className="visually-hidden">{tx.t(`menu.tags.${tag}`)}</span>
        </span>
      ))}
    </span>
  );
}

export type DayCategory = { category: Category; expected: number | null };

export type DayColumnProps = {
  day: IsoDate;
  open: boolean;
  /** Yayındaki menüde kapanış geçti: düzenleme yok. */
  locked: boolean;
  /** Kapanış geçti (durumdan bağımsız): gün açılıp kapatılamaz. */
  passed: boolean;
  deadline: string | undefined;
  categories: DayCategory[];
  items: MenuItem[];
  allItems: MenuItem[];
  /** Kalemlerin taşınabileceği (açık, kilitsiz) günler. */
  editableDays: IsoDate[];
  openMenu: string | null;
  setOpenMenu: (key: string | null) => void;
  onAdd: (day: IsoDate, categoryId: number) => void;
  onToggleDay: (day: IsoDate, open: boolean) => void;
  onMove: (item: MenuItem, dir: -1 | 1) => void;
  onMoveDay: (item: MenuItem, day: IsoDate) => void;
  onRemove: (item: MenuItem) => void;
  tx: Text;
};

export function DayColumn(p: DayColumnProps) {
  const { tx, day } = p;
  const headingId = useId();
  const dayMenuKey = `day:${day}`;
  const dayMenuOpen = p.openMenu === dayMenuKey;
  const editable = p.open && !p.locked;
  const dayName = tx.weekday(day);

  return (
    <section
      className={`wm-day glass${p.open ? "" : " wm-day--closed"}`}
      aria-labelledby={headingId}
      data-day={day}
    >
      <header className="wm-day__head">
        <div className="wm-day__title">
          <h2 id={headingId}>
            {dayName} <span className="wm-day__date">{tx.shortDate(day)}</span>
          </h2>
          {!p.open ? (
            <StatusPill tone="neutral">{tx.t("admin.weeklyMenu.day.closed")}</StatusPill>
          ) : p.locked ? (
            <StatusPill tone="warning">{tx.t("admin.weeklyMenu.day.locked")}</StatusPill>
          ) : p.deadline ? (
            <span className="wm-day__deadline">
              {tx.t("admin.weeklyMenu.day.deadline", { time: tx.time(p.deadline) })}
            </span>
          ) : null}
        </div>
        {p.passed ? null : (
          <div className="wm-menu-root" data-menu-root>
            <IconButton
              label={tx.t("admin.weeklyMenu.day.menu", { day: tx.longDate(day) })}
              icon={<MoreIcon />}
              variant="plain"
              aria-expanded={dayMenuOpen}
              data-focus={dayMenuKey}
              onClick={() => p.setOpenMenu(dayMenuOpen ? null : dayMenuKey)}
            />
            {dayMenuOpen ? (
              <div
                className="wm-menu glass"
                role="group"
                aria-label={tx.t("admin.weeklyMenu.day.menu", { day: tx.longDate(day) })}
              >
                <button type="button" className="wm-menu__item" onClick={() => p.onToggleDay(day, !p.open)}>
                  {tx.t(p.open ? "admin.weeklyMenu.day.close" : "admin.weeklyMenu.day.open")}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </header>

      {!p.open ? (
        <p className="wm-day__note">{tx.t("admin.weeklyMenu.day.closedNote")}</p>
      ) : (
        <>
          {p.locked ? <p className="wm-day__note">{tx.t("admin.weeklyMenu.day.lockedNote")}</p> : null}
          {p.categories.map(({ category, expected }) => {
            const group = groupOf(p.items, day, category.id);
            const name = tx.text(category.name_i18n);
            const off = expected !== null && group.length !== expected;
            const canAdd = editable && (expected === null || group.length < expected);
            return (
              <div key={category.id} className="wm-cat">
                <h3 className="wm-cat__title">
                  <span>{name}</span>
                  {expected !== null ? (
                    <span className={`wm-cat__count${off ? " wm-cat__count--off" : ""}`}>
                      {tx.t("admin.weeklyMenu.slot.count", { count: group.length, expected })}
                    </span>
                  ) : null}
                </h3>
                {group.length ? (
                  <ul className="wm-items">
                    {group.map((item, index) => (
                      <ItemRow
                        key={item.id}
                        item={item}
                        first={index === 0}
                        last={index === group.length - 1}
                        editable={editable}
                        targets={moveTargets(p.allItems, item.id, p.editableDays)}
                        {...p}
                      />
                    ))}
                  </ul>
                ) : null}
                {canAdd ? (
                  <button
                    type="button"
                    className="wm-slot"
                    data-focus={`slot:${day}:${category.id}`}
                    aria-label={tx.t("admin.weeklyMenu.slot.addAria", {
                      day: tx.longDate(day),
                      category: name,
                    })}
                    onClick={() => p.onAdd(day, category.id)}
                  >
                    <PlusIcon />
                    {tx.t("admin.weeklyMenu.slot.add")}
                  </button>
                ) : null}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

function ItemRow(
  p: DayColumnProps & {
    item: MenuItem;
    first: boolean;
    last: boolean;
    editable: boolean;
    targets: IsoDate[];
  },
) {
  const { tx, item } = p;
  const key = `item:${item.id}`;
  const open = p.openMenu === key;
  const name = tx.text(item.dish.name_i18n);
  return (
    <li className="wm-item-wrap">
      <div className="wm-item">
        <DishImage src={dishThumb(item.dish)} alt="" size="sm" className="wm-item__img" />
        <span className="wm-item__text">
          <span className="wm-item__name">{name}</span>
          <DishTags tags={item.dish.tags} tx={tx} />
        </span>
        {p.editable ? (
          <span className="wm-menu-root" data-menu-root>
            <IconButton
              label={tx.t("admin.weeklyMenu.item.actions", { dish: name })}
              icon={<MoreIcon />}
              variant="plain"
              aria-expanded={open}
              data-focus={key}
              onClick={() => p.setOpenMenu(open ? null : key)}
            />
          </span>
        ) : null}
      </div>
      {open ? (
        <div
          className="wm-menu wm-menu--inline glass"
          role="group"
          aria-label={tx.t("admin.weeklyMenu.item.actions", { dish: name })}
          data-menu-root
        >
          {p.first ? null : (
            <button type="button" className="wm-menu__item" onClick={() => p.onMove(item, -1)}>
              {tx.t("admin.weeklyMenu.item.up")}
            </button>
          )}
          {p.last ? null : (
            <button type="button" className="wm-menu__item" onClick={() => p.onMove(item, 1)}>
              {tx.t("admin.weeklyMenu.item.down")}
            </button>
          )}
          {p.targets.map((d) => (
            <button key={d} type="button" className="wm-menu__item" onClick={() => p.onMoveDay(item, d)}>
              {tx.t("admin.weeklyMenu.item.moveTo", { day: tx.weekday(d) })}
            </button>
          ))}
          <button
            type="button"
            className="wm-menu__item wm-menu__item--danger"
            onClick={() => p.onRemove(item)}
          >
            {tx.t("admin.weeklyMenu.item.remove")}
          </button>
        </div>
      ) : null}
    </li>
  );
}
