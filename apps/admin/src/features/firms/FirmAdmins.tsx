import { Button, StatusPill } from "@cma/ui";
import { Link } from "react-router-dom";
import { withFirm } from "../../layout/firmSelection.ts";
import type { AdminUser } from "../admins/logic.ts";
import { useText } from "./useText.ts";

/**
 * Firmanın yetkilileri (#15): durum (davet bekliyor / aktif), ekleme (Yöneticiler ekranının formu) ve
 * Yöneticiler'de firma süzgeciyle açma (`/yoneticiler?firma=<id>`).
 */
export function FirmAdmins({
  firmId,
  admins,
  onAdd,
}: {
  firmId: string;
  admins: readonly AdminUser[];
  onAdd: () => void;
}) {
  const { t } = useText();
  return (
    <section className="fm-section" aria-labelledby="fm-admins-title">
      <h3 id="fm-admins-title" className="fm-section__title">
        {t("admin.firms.admins.title")}
      </h3>
      {admins.length ? (
        <ul className="fm-group fm-admins">
          {admins.map((a) => {
            const name = a.full_name?.trim() || a.email;
            return (
              <li key={a.user_id} className="fm-row">
                <span className="fm-row__text">
                  <span className="fm-row__label">{name}</span>
                  {name !== a.email ? <span className="fm-row__sub">{a.email}</span> : null}
                </span>
                {a.pending ? (
                  <StatusPill tone="warning">{t("admin.firms.admins.pending")}</StatusPill>
                ) : (
                  <StatusPill tone="success">{t("admin.firms.admins.active")}</StatusPill>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="secondary fm-empty">{t("admin.firms.admins.empty")}</p>
      )}
      <div className="fm-actions">
        <Button aria-haspopup="dialog" onClick={onAdd}>
          {t("admin.firms.admins.add")}
        </Button>
        <Link className="fm-link" to={withFirm("/yoneticiler", firmId)}>
          {t("admin.firms.admins.manage")}
        </Link>
      </div>
    </section>
  );
}
