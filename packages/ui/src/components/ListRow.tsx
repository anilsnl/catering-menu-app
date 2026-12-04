import type { ReactNode } from "react";
import { cx } from "../util.ts";

export type ListRowProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Sol: avatar ya da görsel. */
  leading?: ReactNode;
  /** Sağ: kapsül, değer ya da düğmeler. Satır tıklanabilirse buraya düğme koyma. */
  trailing?: ReactNode;
  /** Verilirse satırın tamamı bağlantı olur. */
  href?: string;
  /** Verilirse satırın tamamı düğme olur. */
  onClick?: () => void;
  className?: string;
};

/** Liste satırı: avatar + iki satır metin + aksesuar. Izgara tablo yerine kullanılır. */
export function ListRow({ title, subtitle, leading, trailing, href, onClick, className }: ListRowProps) {
  const content = (
    <>
      {leading ? <span className="cma-row__leading">{leading}</span> : null}
      <span className="cma-row__text">
        <span className="cma-row__title">{title}</span>
        {subtitle ? <span className="cma-row__subtitle">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="cma-row__trailing">{trailing}</span> : null}
    </>
  );
  const cls = cx("cma-row", (href || onClick) && "cma-row--interactive", className);
  if (href) {
    return (
      <a href={href} className={cls}>
        {content}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {content}
      </button>
    );
  }
  return <div className={cls}>{content}</div>;
}
