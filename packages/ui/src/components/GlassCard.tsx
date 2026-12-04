import type { HTMLAttributes } from "react";

/** Liquid Glass yüzeyi. Tasarım kuralları: docs/design.md */
export function GlassCard({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <section className={["glass", "card", className].filter(Boolean).join(" ")} {...rest} />;
}
