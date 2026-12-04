import { Button, Select, StatusPill } from "@cma/ui";
import { useState, type FormEvent, type RefObject } from "react";
import { grantAdmin } from "./api.ts";
import { errorKey, removeBlock, type AdminUser, type Firm } from "./logic.ts";
import { useText } from "./useText.ts";

/**
 * Kişi detayı (#70): firmaları (çıkar), başka firmaya ekleme, yetkiyi kaldırma. Kendi satırında
 * kaldırma yok; son catering yöneticisinde kaldırma kapalı (sunucu ikisini de ayrıca reddeder).
 * Çıkarma ve kaldırma onay penceresi açar (sayfa yönetir).
 */
export function PersonDetail({
  person,
  firms,
  meId,
  cateringCount,
  notice,
  firmsHeading,
  onRevoke,
  onRemove,
  onLinked,
}: {
  person: AdminUser;
  firms: readonly Firm[];
  meId: string;
  cateringCount: number;
  /** Panel içi sonuç duyurusu (`role="status"`). */
  notice: string;
  /** Firmadan çıkarıldıktan sonra odağın gideceği başlık (tetikleyen düğme artık yok). */
  firmsHeading: RefObject<HTMLHeadingElement | null>;
  onRevoke: (firm: Firm) => void;
  onRemove: () => void;
  onLinked: (firm: Firm, message: string) => void;
}) {
  const { t, nameOf, lastSignIn } = useText();
  const name = nameOf(person);
  const isFirmAdmin = person.role === "firm_admin";
  const linked = person.firm_ids.flatMap((id) => firms.filter((f) => f.id === id));
  const available = firms.filter((f) => !person.firm_ids.includes(f.id));
  const block = removeBlock(person, meId, cateringCount);

  const [firmId, setFirmId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function addToFirm(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const firm = available.find((f) => f.id === firmId);
    if (!firm) {
      setError(t("admin.admins.form.errors.firm"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      // Var olan hesap: davet gitmez, yalnızca firma bağı eklenir (linked)
      const r = await grantAdmin({ email: person.email, role: "firm_admin", firmId: firm.id });
      if (r.status === "invite_required") throw new Error("hesap yok");
      setFirmId("");
      onLinked(firm, t("admin.admins.result.firmAdded", { name, firm: firm.name }));
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-detail">
      <div className="adm-detail__meta">
        <p className="adm-detail__email">{person.email}</p>
        <div className="adm-detail__pills">
          <StatusPill tone={isFirmAdmin ? "role" : "info"}>{t(`admin.role.${person.role}`)}</StatusPill>
          {person.user_id === meId ? <StatusPill tone="neutral">{t("admin.admins.you")}</StatusPill> : null}
          {person.pending ? (
            <StatusPill tone="warning">{t("admin.admins.pending")}</StatusPill>
          ) : person.last_sign_in_at ? (
            <span className="secondary adm-detail__seen">{lastSignIn(person.last_sign_in_at)}</span>
          ) : null}
        </div>
      </div>

      <p role="status" className="adm-detail__notice">
        {notice}
      </p>

      {isFirmAdmin ? (
        <section className="adm-detail__section" aria-labelledby="adm-firms-title">
          <h3 id="adm-firms-title" ref={firmsHeading} tabIndex={-1} className="adm-detail__title">
            {t("admin.admins.detail.firms")}
          </h3>
          {linked.length ? (
            <ul className="adm-firm-list">
              {linked.map((f) => (
                <li key={f.id}>
                  <span className="adm-firm-list__name">{f.name}</span>
                  <Button
                    variant="destructive"
                    aria-label={t("admin.admins.detail.revokeLabel", { firm: f.name })}
                    onClick={() => onRevoke(f)}
                  >
                    {t("admin.admins.detail.revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="secondary adm-detail__empty">{t("admin.admins.detail.noFirms")}</p>
          )}
          {available.length ? (
            <form className="adm-add-firm" noValidate onSubmit={(e) => void addToFirm(e)}>
              <Select
                label={t("admin.admins.detail.addToFirm")}
                placeholder={t("admin.admins.form.firmPlaceholder")}
                options={available.map((f) => ({ value: f.id, label: f.name }))}
                value={firmId}
                onChange={(e) => setFirmId(e.target.value)}
              />
              <Button type="submit" aria-disabled={busy || undefined}>
                {t("admin.admins.detail.addToFirmSubmit")}
              </Button>
            </form>
          ) : (
            <p className="secondary adm-detail__empty">{t("admin.admins.detail.allFirms")}</p>
          )}
          {error ? (
            <p role="alert" className="adm-error">
              {error}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="adm-detail__section" aria-labelledby="adm-access-title">
        <h3 id="adm-access-title" className="adm-detail__title">
          {t("admin.admins.detail.access")}
        </h3>
        {block === "self" ? (
          <p className="secondary adm-detail__empty">{t("admin.admins.detail.selfNote")}</p>
        ) : (
          <>
            <p id="adm-remove-note" className="secondary adm-detail__empty">
              {t(block === "last" ? "admin.admins.detail.lastNote" : "admin.admins.detail.removeNote")}
            </p>
            <Button
              variant="destructive"
              className="adm-detail__remove"
              disabled={block === "last"}
              aria-describedby="adm-remove-note"
              onClick={onRemove}
            >
              {t("admin.admins.detail.remove")}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
