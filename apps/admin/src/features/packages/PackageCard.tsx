import { imageSrcSet, imageUrl } from "@cma/supabase/images";
import { StatusPill } from "@cma/ui";
import tenant from "virtual:tenant";
import type { PackageItem } from "./api.ts";
import { offeredCategoryCount, totalOptions } from "./rules.ts";
import { useText } from "../../shared/useText.ts";

/** Kapak görseli yoksa dekoratif tabaklar (tasarım tuvali); çeşit paketin sırasına göre. */
const PLATE_SETS = [
  ["soup", "red", "cream"],
  ["cream", "soup", "green"],
  ["green", "cream", "red"],
] as const;

export function PackageCard({
  pkg,
  index,
  selected,
  onSelect,
}: {
  pkg: PackageItem;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t, text } = useText();
  const description = text(pkg.description_i18n);
  const plates = PLATE_SETS[index % PLATE_SETS.length] ?? PLATE_SETS[0];
  return (
    <li>
      <button type="button" className="pk-card glass" aria-pressed={selected} onClick={onSelect}>
        <span className="pk-card__cover" aria-hidden="true">
          {pkg.cover_path ? (
            <img
              src={imageUrl(tenant.supabase.url, "packages", pkg.cover_path, 400)}
              srcSet={imageSrcSet(tenant.supabase.url, "packages", pkg.cover_path)}
              sizes="(max-width: 720px) 100vw, 320px"
              alt=""
              loading="lazy"
              decoding="async"
            />
          ) : (
            plates.map((p, i) => <span key={i} className={`pk-plate pk-plate--${p} pk-plate--${i}`} />)
          )}
        </span>
        <span className="pk-card__body">
          <span className="pk-card__title">
            <span className="pk-card__name">{text(pkg.name_i18n)}</span>
            <StatusPill tone="neutral">
              {t("admin.packages.firmCount", { count: pkg.firms.length })}
            </StatusPill>
          </span>
          {description ? <span className="pk-card__desc">{description}</span> : null}
          <span className="pk-card__rule">
            {pkg.package_rules.length
              ? t("admin.packages.ruleSummary", {
                  options: totalOptions(pkg.package_rules),
                  categories: offeredCategoryCount(pkg.package_rules),
                })
              : t("admin.packages.noRules")}
          </span>
        </span>
      </button>
    </li>
  );
}
