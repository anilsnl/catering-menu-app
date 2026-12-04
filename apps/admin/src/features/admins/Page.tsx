import { Avatar, Button, GlassCard, GlassPanel, SegmentedControl, Select, StatusPill } from "@cma/ui";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider.tsx";
import { FIRM_PARAM } from "../../layout/firmSelection.ts";
import { PageHeader } from "../../layout/PageHeader.tsx";
import type { Role } from "../../navigation.ts";
import { AddForm } from "./AddForm.tsx";
import "./admins.css";
import { loadAdmins, removeAdmin, revokeFirmAdmin } from "./api.ts";
import { ConfirmPanel } from "./ConfirmPanel.tsx";
import { byRole, errorKey, filterByFirm, type AdminUser, type Firm } from "./logic.ts";
import { PersonDetail } from "./PersonDetail.tsx";
import { useNarrow } from "./useNarrow.ts";
import { useText } from "./useText.ts";

type Data =
  { status: "loading" } | { status: "error" } | { status: "ready"; users: AdminUser[]; firms: Firm[] };

type Confirm = { kind: "revoke"; person: AdminUser; firm: Firm } | { kind: "remove"; person: AdminUser };

/**
 * Pencere kapandıktan sonra yapılacaklar. Açık modal pencere arkasındaki içerik ekran okuyucuya
 * kapalıdır; duyuru ve odak, pencere kapandıktan sonra yerleşir.
 */
type After = { notice?: string; panelNotice?: string; focus?: () => HTMLElement | null };

const LIST_TITLE_ID = "adm-list-title";

function ChevronIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/** Yöneticiler (#70): catering yöneticileri ve firma yetkilileri; ekleme, firma bağları, yetki kaldırma. */
export default function AdminsPage() {
  const auth = useAuth();
  const meId = auth.status === "ready" ? auth.user.id : "";
  const { t, lang, nameOf, lastSignIn } = useText();
  const narrow = useNarrow();
  const [params, setParams] = useSearchParams();
  const filterParam = params.get(FIRM_PARAM);

  const [data, setData] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // Firma filtresiyle açılırsa (#15 firma detayından) firma yetkilileri sekmesi
  const [tab, setTab] = useState<Role>(() => (filterParam ? "firm_admin" : "catering_admin"));
  const [adding, setAdding] = useState<{ role: Role; session: number } | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [notice, setNotice] = useState("");
  const [panelNotice, setPanelNotice] = useState("");
  const after = useRef<After | null>(null);
  const listTitle = useRef<HTMLHeadingElement>(null);
  const firmsHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadAdmins()
      .then((d) => !cancelled && setData({ status: "ready", ...d }))
      .catch(() => !cancelled && setData({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Pencere kapandıysa bekleyen duyuruyu ve odağı uygula (kapanış efekti alt bileşende önce çalışır)
  useEffect(() => {
    const a = after.current;
    if (!a || confirm || adding) return;
    after.current = null;
    if (a.notice !== undefined) setNotice(a.notice);
    if (a.panelNotice !== undefined) setPanelNotice(a.panelNotice);
    a.focus?.()?.focus();
  }, [confirm, adding]);

  const refresh = () => {
    loadAdmins()
      .then((d) => setData({ status: "ready", ...d }))
      .catch(() => undefined);
  };

  const addLabel = t(tab === "catering_admin" ? "admin.admins.addCatering" : "admin.admins.addFirm");
  const header = (
    <PageHeader
      title={t("admin.nav.admins")}
      eyebrow={t("admin.admins.eyebrow")}
      actions={
        data.status === "ready" ? (
          <Button
            variant="primary"
            aria-haspopup="dialog"
            onClick={() => {
              setNotice("");
              setAdding({ role: tab, session: (adding?.session ?? 0) + 1 });
            }}
          >
            {addLabel}
          </Button>
        ) : null
      }
    />
  );

  if (data.status !== "ready") {
    return (
      <>
        {header}
        {data.status === "loading" ? (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        ) : (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.admins.errors.load")}</p>
            <Button
              onClick={() => {
                setData({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          </GlassCard>
        )}
      </>
    );
  }

  const { users, firms } = data;
  const firmName = new Map(firms.map((f) => [f.id, f.name]));
  const catering = byRole(users, "catering_admin");
  const filterId = filterParam && firmName.has(filterParam) ? filterParam : null;
  const rows = tab === "catering_admin" ? catering : filterByFirm(byRole(users, "firm_admin"), filterId);
  const person = users.find((u) => u.user_id === personId) ?? null;
  const tabLabel = t(tab === "catering_admin" ? "admin.admins.tabs.catering" : "admin.admins.tabs.firm");

  const setFilter = (id: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id) next.set(FIRM_PARAM, id);
        else next.delete(FIRM_PARAM);
        return next;
      },
      { replace: true },
    );

  const updateUser = (userId: string, change: (u: AdminUser) => AdminUser | null) =>
    setData((d) =>
      d.status !== "ready"
        ? d
        : {
            ...d,
            users: d.users.flatMap((u) => {
              if (u.user_id !== userId) return [u];
              const next = change(u);
              return next ? [next] : [];
            }),
          },
    );

  const openPerson = (id: string) => {
    setPanelNotice("");
    setPersonId(id);
  };

  const ask = (c: Confirm) => {
    setConfirmError("");
    setConfirmBusy(false);
    setConfirm(c);
  };

  async function runConfirm() {
    if (!confirm) return;
    const c = confirm;
    const name = nameOf(c.person);
    setConfirmBusy(true);
    setConfirmError("");
    try {
      if (c.kind === "revoke") {
        await revokeFirmAdmin(c.person.user_id, c.firm.id);
        updateUser(c.person.user_id, (u) => ({
          ...u,
          firm_ids: u.firm_ids.filter((id) => id !== c.firm.id),
        }));
        // Tetikleyen "Çıkar" düğmesi kalktı: odak panelin "Firmaları" başlığına
        after.current = {
          panelNotice: t("admin.admins.result.revoked", { name, firm: c.firm.name }),
          focus: () => firmsHeading.current,
        };
      } else {
        await removeAdmin(c.person.user_id);
        updateUser(c.person.user_id, () => null);
        setPersonId(null);
        // Kişinin satırı kalktı: odak listenin başlığına
        after.current = {
          notice: t("admin.admins.result.removed", { name }),
          focus: () => listTitle.current,
        };
      }
      setConfirm(null);
    } catch (err) {
      const key = errorKey(err);
      setConfirmError(t(key));
      if (key.endsWith(".not_found") || key.endsWith(".not_member")) refresh();
    } finally {
      setConfirmBusy(false);
    }
  }

  const confirmText =
    confirm?.kind === "revoke"
      ? {
          title: t("admin.admins.confirm.revokeTitle"),
          body: t("admin.admins.confirm.revokeBody", {
            name: nameOf(confirm.person),
            firm: confirm.firm.name,
          }),
          yes: t("admin.admins.confirm.revokeYes"),
        }
      : {
          title: t("admin.admins.confirm.removeTitle"),
          body: confirm ? t("admin.admins.confirm.removeBody", { name: nameOf(confirm.person) }) : "",
          yes: t("admin.admins.confirm.removeYes"),
        };

  const tabOptions = [
    { value: "catering_admin" as const, label: t("admin.admins.tabs.catering") },
    { value: "firm_admin" as const, label: t("admin.admins.tabs.firm") },
  ];

  return (
    <>
      {header}
      <p role="status" className="adm-notice">
        {notice}
      </p>

      <SegmentedControl
        className="adm-tabs"
        label={t("admin.admins.tabs.label")}
        options={tabOptions}
        value={tab}
        onChange={setTab}
        layout={narrow ? "fill" : "inline"}
      />

      <GlassCard padding="none" className="adm-list-card" aria-labelledby={LIST_TITLE_ID}>
        <div className="adm-list-head">
          <div className="adm-list-head__text">
            <h2 id={LIST_TITLE_ID} ref={listTitle} tabIndex={-1} className="adm-list-head__title">
              {tabLabel}
            </h2>
            <p className="secondary adm-list-head__count">
              {t("admin.admins.count", { count: rows.length })}
            </p>
          </div>
          {tab === "firm_admin" ? (
            <Select
              className="adm-filter"
              label={t("admin.admins.filter.label")}
              placeholder={t("admin.admins.filter.all")}
              options={firms.map((f) => ({ value: f.id, label: f.name }))}
              value={filterId ?? ""}
              onChange={(e) => setFilter(e.target.value)}
            />
          ) : null}
        </div>
        {rows.length ? (
          <ul className="adm-list">
            {rows.map((u) => {
              const name = nameOf(u);
              const mine = u.user_id === meId;
              const userFirms = u.firm_ids.flatMap((id) =>
                firmName.has(id) ? [firmName.get(id) as string] : [],
              );
              return (
                <li key={u.user_id}>
                  <button
                    type="button"
                    className="cma-row cma-row--interactive adm-row"
                    aria-haspopup="dialog"
                    onClick={() => openPerson(u.user_id)}
                  >
                    <Avatar name={name} locale={lang} />
                    <span className="adm-row__text">
                      <span className="adm-row__name">
                        {name}
                        {mine ? <StatusPill tone="neutral">{t("admin.admins.you")}</StatusPill> : null}
                      </span>
                      {u.full_name?.trim() ? <span className="adm-row__email">{u.email}</span> : null}
                      {u.role === "firm_admin" ? (
                        <span className="adm-row__firms">
                          {userFirms.length ? (
                            userFirms.map((f) => (
                              <StatusPill key={f} tone="neutral">
                                {f}
                              </StatusPill>
                            ))
                          ) : (
                            <span className="adm-row__nofirm">{t("admin.admins.noFirm")}</span>
                          )}
                        </span>
                      ) : null}
                    </span>
                    <span className="adm-row__status">
                      {u.pending ? (
                        <StatusPill tone="warning">{t("admin.admins.pending")}</StatusPill>
                      ) : u.last_sign_in_at ? (
                        <span className="adm-row__seen">{lastSignIn(u.last_sign_in_at)}</span>
                      ) : null}
                    </span>
                    <span className="adm-row__chevron">
                      <ChevronIcon />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="secondary adm-empty">
            {t(filterId && tab === "firm_admin" ? "admin.admins.emptyFiltered" : "admin.admins.empty")}
          </p>
        )}
      </GlassCard>

      <GlassPanel
        open={adding !== null}
        onClose={() => setAdding(null)}
        title={t(
          adding?.role === "firm_admin" ? "admin.admins.form.titleFirm" : "admin.admins.form.titleCatering",
        )}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
      >
        {adding ? (
          <AddForm
            key={adding.session}
            role={adding.role}
            firms={firms}
            defaultFirmId={adding.role === "firm_admin" ? filterId : null}
            onDone={(message) => {
              // Panel kapanınca odak "Ekle" düğmesine döner (GlassPanel); duyuru ondan sonra
              after.current = { notice: message };
              setAdding(null);
              refresh();
            }}
          />
        ) : null}
      </GlassPanel>

      <GlassPanel
        open={person !== null}
        onClose={() => setPersonId(null)}
        title={person ? nameOf(person) : ""}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
      >
        {person ? (
          <PersonDetail
            person={person}
            firms={firms}
            meId={meId}
            cateringCount={catering.length}
            notice={panelNotice}
            firmsHeading={firmsHeading}
            onRevoke={(firm) => ask({ kind: "revoke", person, firm })}
            onRemove={() => ask({ kind: "remove", person })}
            onLinked={(firm, message) => {
              updateUser(person.user_id, (u) => ({ ...u, firm_ids: [...u.firm_ids, firm.id] }));
              setPanelNotice(message);
            }}
          />
        ) : null}
      </GlassPanel>

      <ConfirmPanel
        open={confirm !== null}
        narrow={narrow}
        title={confirmText.title}
        body={confirmText.body}
        yesLabel={confirmText.yes}
        busy={confirmBusy}
        error={confirmError}
        onConfirm={() => void runConfirm()}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
