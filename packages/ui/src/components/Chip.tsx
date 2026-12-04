import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../util.ts";

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> & {
  selected: boolean;
  /** Sol taraftaki küçük görsel (ör. paket tabağı). */
  leading?: ReactNode;
};

/** Seçilebilir kapsül (filtre, paket seçimi). Durum `aria-pressed` ile duyurulur. */
export function Chip({ selected, leading, className, type = "button", children, ...rest }: ChipProps) {
  return (
    <button type={type} aria-pressed={selected} className={cx("cma-chip", className)} {...rest}>
      {leading ? (
        <span className="cma-chip__leading" aria-hidden="true">
          {leading}
        </span>
      ) : null}
      {children}
    </button>
  );
}

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "role";

export type StatusPillProps = {
  tone: StatusTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** Durum kapsülü. Anlam yalnız renkle verilmez: metin her zaman vardır. */
export function StatusPill({ tone, icon, children, className }: StatusPillProps) {
  return (
    <span className={cx("cma-pill", `cma-pill--${tone}`, className)}>
      {icon ? (
        <span className="cma-pill__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}
