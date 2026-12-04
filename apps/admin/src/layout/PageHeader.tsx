import { useEffect, type ReactNode } from "react";
import tenant from "virtual:tenant";

/** Sayfa başlığı; belge başlığını da günceller. */
export function PageHeader({
  title,
  eyebrow,
  actions,
}: {
  title: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · ${tenant.name}`;
  }, [title]);
  return (
    <header className="admin-page-header">
      <div>
        {eyebrow ? <p className="admin-page-header__eyebrow">{eyebrow}</p> : null}
        <h1 className="large-title">{title}</h1>
      </div>
      {actions ? <div className="admin-page-header__actions">{actions}</div> : null}
    </header>
  );
}
