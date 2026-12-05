import { safeImageProps } from "@cma/supabase/images";
import { Button, Chip, DishImage, GlassPanel, SearchField } from "@cma/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import tenant from "virtual:tenant";
import type { Category, Dish } from "./api.ts";
import { DishTags } from "./DayColumn.tsx";
import { matchesQuery } from "./search.ts";
import type { Text } from "./useText.ts";
import type { IsoDate } from "./week.ts";

const SEARCH_ID = "wm-picker-search";

export type PickerTarget = { day: IsoDate; categoryId: number };

/** Result of the last action taken in the picker, shown and announced inside it. */
export type PickerFeedback = { message: string; error: string };

type Props = {
  target: PickerTarget | null;
  library: Dish[] | null;
  categories: Category[];
  /** O gün menüde olan yemekler (tekrar eklenemez). */
  onDay: Set<string>;
  /** Hedef kategoride kaç kalem var / kural kaç istiyor. */
  progress: { count: number; expected: number | null };
  feedback: PickerFeedback;
  /** Given when the library failed to load: offers to load it again. */
  onRetry?: () => void;
  onPick: (dish: Dish) => void;
  onClose: () => void;
  tx: Text;
};

/** Kütüphaneden seçim: yalnızca aktif yemekler, Türkçe karakter duyarsız arama, kategori filtresi. */
export function PickerPanel({
  target,
  library,
  categories,
  onDay,
  progress,
  feedback,
  onRetry,
  onPick,
  onClose,
  tx,
}: Props) {
  const [query, setQuery] = useState("");
  // Pencere hangi yuva için açıldıysa filtre o kategoriyle başlar; değişince sıfırlanır
  const [filter, setFilter] = useState<{ for: string; category: number | "all" } | null>(null);
  const targetKey = target ? `${target.day}:${target.categoryId}` : "";
  const category = filter?.for === targetKey ? filter.category : (target?.categoryId ?? "all");

  const list = useMemo(() => {
    const rows = (library ?? []).filter(
      (d) =>
        d.is_active &&
        (category === "all" || d.category_id === category) &&
        matchesQuery(
          Object.values(d.name_i18n ?? {}).filter((v): v is string => typeof v === "string"),
          query,
        ),
    );
    return rows.sort((a, b) => tx.text(a.name_i18n).localeCompare(tx.text(b.name_i18n), tx.lang));
  }, [library, category, query, tx]);

  const targetCategory = categories.find((c) => c.id === target?.categoryId);

  // A retry that succeeds removes the retry button: continue in the search field instead of on <body>.
  const retrying = useRef(false);
  useEffect(() => {
    if (!library || !retrying.current) return;
    retrying.current = false;
    document.getElementById(SEARCH_ID)?.focus();
  }, [library]);

  return (
    <GlassPanel
      open={target !== null}
      onClose={() => {
        setQuery("");
        setFilter(null);
        onClose();
      }}
      title={tx.t("admin.weeklyMenu.picker.title")}
      closeLabel={tx.t("common.close")}
      footer={
        <>
          {/* Always mounted, so that a new message is announced (the page's own regions are inert while the
              picker is open). */}
          <div className="wm-picker__feedback">
            <p className="wm-picker__message" role="status">
              {feedback.message}
            </p>
            <p className="wm-picker__error" role="alert">
              {feedback.error}
            </p>
          </div>
          <Button variant="primary" onClick={onClose}>
            {tx.t("admin.weeklyMenu.picker.done")}
          </Button>
        </>
      }
    >
      {target && targetCategory ? (
        <p className="wm-picker__target">
          {tx.t("admin.weeklyMenu.picker.target", {
            day: tx.longDate(target.day),
            category: tx.text(targetCategory.name_i18n),
          })}
          {progress.expected !== null ? (
            <span className="wm-picker__progress">
              {tx.t("admin.weeklyMenu.picker.progress", {
                category: tx.text(targetCategory.name_i18n),
                count: progress.count,
                expected: progress.expected,
              })}
            </span>
          ) : null}
        </p>
      ) : null}
      <SearchField
        id={SEARCH_ID}
        label={tx.t("admin.weeklyMenu.picker.search")}
        placeholder={tx.t("admin.weeklyMenu.picker.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="wm-picker__filters" role="group" aria-label={tx.t("admin.weeklyMenu.picker.category")}>
        <Chip selected={category === "all"} onClick={() => setFilter({ for: targetKey, category: "all" })}>
          {tx.t("admin.weeklyMenu.picker.all")}
        </Chip>
        {categories.map((c) => (
          <Chip
            key={c.id}
            selected={category === c.id}
            onClick={() => setFilter({ for: targetKey, category: c.id })}
          >
            {tx.text(c.name_i18n)}
          </Chip>
        ))}
      </div>
      <p className="wm-picker__count" role="status">
        {library
          ? tx.t("admin.weeklyMenu.picker.results", { count: list.length })
          : feedback.error
            ? null
            : tx.t("common.loading")}
      </p>
      {!library && onRetry ? (
        <Button
          className="wm-picker__retry"
          onClick={() => {
            retrying.current = true;
            onRetry();
          }}
        >
          {tx.t("common.retry")}
        </Button>
      ) : null}
      {library && list.length === 0 ? (
        <p className="secondary">{tx.t("admin.weeklyMenu.picker.empty")}</p>
      ) : null}
      <ul className="wm-picker__list">
        {list.map((d) => {
          const added = onDay.has(d.id);
          const name = tx.text(d.name_i18n);
          return (
            <li key={d.id}>
              {/* `aria-disabled`, not `disabled`: the row just added keeps focus instead of dropping it to <body>. */}
              <button
                type="button"
                className="wm-pick"
                aria-disabled={added || undefined}
                onClick={() => !added && onPick(d)}
              >
                <DishImage
                  {...safeImageProps(tenant.supabase.url, "dishes", d.image_path)}
                  alt=""
                  size="sm"
                />
                <span className="wm-pick__name">{name}</span>
                <DishTags tags={d.tags} tx={tx} />
                {added ? (
                  <span className="wm-pick__added">{tx.t("admin.weeklyMenu.picker.added")}</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </GlassPanel>
  );
}
