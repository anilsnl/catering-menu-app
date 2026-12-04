import type { HTMLAttributes } from "react";
import { cx } from "../util.ts";

/** Mobilde ekranın altında yüzen cam çubuk (ör. seçim sayısı + Onayla). Güvenli alanı korur. */
export function FloatingBar({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("cma-floating-bar", className)} {...rest} />;
}
