import { avatarColor, cx, initials, textOn } from "../util.ts";

export type AvatarProps = {
  name: string;
  /** Baş harflerin büyütülmesi için (tr: i → İ). */
  locale?: string;
  size?: "sm" | "md" | "lg";
  /** Verilmezse ada göre sabit renk. */
  color?: string;
  /** Verilirse avatar `role="img"` ile adlandırılır; yoksa dekoratif (ad yanında yazılıdır). */
  label?: string;
  className?: string;
};

/** Baş harfli yuvarlak avatar. Yazı rengi zemine göre siyah ya da beyaz (≥ 4.5:1). */
export function Avatar({ name, locale, size = "md", color, label, className }: AvatarProps) {
  const bg = color ?? avatarColor(name);
  return (
    <span
      className={cx("cma-avatar", `cma-avatar--${size}`, className)}
      style={{ background: bg, color: textOn(bg) }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {initials(name, locale)}
    </span>
  );
}
