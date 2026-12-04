import { useState } from "react";
import { cx } from "../util.ts";

export type DishImageProps = {
  /** Görsel adresi (Storage, WebP). Yoksa ya da yüklenemezse tabak yer tutucusu. */
  src?: string | null;
  /** Ekrana uygun boyut için (ör. 400w, 800w, 1200w); `sizes` ile birlikte. */
  srcSet?: string;
  sizes?: string;
  /** Yemek adı. Boş string: dekoratif (ad yanında yazılıysa). */
  alt: string;
  size?: "sm" | "md" | "lg" | "fill";
  shape?: "rounded" | "circle";
  className?: string;
};

const PIXELS = { sm: 40, md: 72, lg: 140 } as const;

/** Yemek fotoğrafı; yoksa boş kutu yerine nötr tabak yer tutucusu (docs/design.md). */
export function DishImage({
  src,
  srcSet,
  sizes,
  alt,
  size = "md",
  shape = "rounded",
  className,
}: DishImageProps) {
  const [failed, setFailed] = useState(false);
  const cls = cx("cma-dish", `cma-dish--${size}`, `cma-dish--${shape}`, className);
  if (!src || failed) {
    return (
      <span
        className={cx(cls, "cma-dish--placeholder")}
        {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
      />
    );
  }
  const px = size === "fill" ? undefined : PIXELS[size];
  return (
    <img
      className={cls}
      src={src}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
