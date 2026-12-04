import type { ComponentType, ReactNode } from "react";
import { cx } from "../util.ts";

export type SidebarItem = {
  id: string;
  label: string;
  href: string;
  /** Renkli kare ikonun zemini (tasarım: her bölümün kendi rengi). */
  color: string;
  icon?: ReactNode;
  current?: boolean;
};

export type SidebarLinkProps = {
  href: string;
  className: string;
  "aria-current"?: "page";
  children: ReactNode;
};

export type SidebarProps = {
  /** `nav` öğesinin erişilebilir adı (sözlükten). */
  label: string;
  items: readonly SidebarItem[];
  brand?: ReactNode;
  footer?: ReactNode;
  /** Router bağlantısı (ör. react-router `Link`); verilmezse `<a>`. */
  linkComponent?: ComponentType<SidebarLinkProps>;
  className?: string;
};

function Anchor({ children, ...rest }: SidebarLinkProps) {
  return <a {...rest}>{children}</a>;
}

/** Admin kenar menüsü: renkli kare ikonlu bağlantılar. Aktif sayfa `aria-current="page"`. */
export function Sidebar({
  label,
  items,
  brand,
  footer,
  linkComponent: Link = Anchor,
  className,
}: SidebarProps) {
  return (
    <nav aria-label={label} className={cx("glass", "cma-sidebar", className)}>
      {brand ? <div className="cma-sidebar__brand">{brand}</div> : null}
      <ul className="cma-sidebar__list">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="cma-sidebar__link"
              {...(item.current ? { "aria-current": "page" as const } : {})}
            >
              <span className="cma-sidebar__icon" style={{ background: item.color }} aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {footer ? <div className="cma-sidebar__footer">{footer}</div> : null}
    </nav>
  );
}
