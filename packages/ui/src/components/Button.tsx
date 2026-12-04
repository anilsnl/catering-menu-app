import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../util.ts";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: vurgu dolgulu kapsül · secondary: cam · destructive: kırmızı · plain: zeminsiz */
  variant?: "primary" | "secondary" | "destructive" | "plain";
  size?: "md" | "lg";
  /** Satırı doldurur (mobil birincil eylem). */
  block?: boolean;
  iconStart?: ReactNode;
};

/** Kapsül buton. Varsayılan `type="button"`: form içinde yanlışlıkla gönderim yapmaz. */
export function Button({
  variant = "secondary",
  size = "md",
  block,
  iconStart,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "cma-btn",
        `cma-btn--${variant}`,
        `cma-btn--${size}`,
        block && "cma-btn--block",
        className,
      )}
      {...rest}
    >
      {iconStart ? (
        <span className="cma-btn__icon" aria-hidden="true">
          {iconStart}
        </span>
      ) : null}
      {children}
    </button>
  );
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> & {
  /** Erişilebilir ad (sözlükten); görünür metin yok. */
  label: string;
  icon: ReactNode;
  variant?: "secondary" | "plain" | "destructive";
};

/** Yalnızca ikonlu yuvarlak buton; dokunma alanı 44 px. */
export function IconButton({
  label,
  icon,
  variant = "secondary",
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx("cma-icon-btn", `cma-icon-btn--${variant}`, className)}
      {...rest}
    >
      <span aria-hidden="true" className="cma-icon-btn__icon">
        {icon}
      </span>
    </button>
  );
}
