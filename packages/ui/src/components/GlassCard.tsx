import type { HTMLAttributes } from "react";
import { cx } from "../util.ts";

export type GlassCardProps = HTMLAttributes<HTMLElement> & {
  /** İç boşluk. `none`: içerik kenara dayanır (liste, görsel). */
  padding?: "none" | "md" | "lg";
};

/** Liquid Glass yüzeyi. Tasarım kuralları: docs/design.md */
export function GlassCard({ className, padding = "lg", ...rest }: GlassCardProps) {
  return <section className={cx("glass", "cma-card", `cma-card--pad-${padding}`, className)} {...rest} />;
}
