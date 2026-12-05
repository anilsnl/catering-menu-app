import { formatFirmCode } from "@cma/supabase/firm-code";
import { Avatar, Button, GlassCard, GlassPanel, StatusPill, useNarrow } from "@cma/ui";
import { useEffect, useRef, useState } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { AddForm } from "../admins/AddForm.tsx";
import "../admins/admins.css";
import { ConfirmPanel } from "../admins/ConfirmPanel.tsx";

import { loadFirms, rotateQr, saveFirm, type FirmRow, type FirmsData } from "./api.ts";
import { FirmDetail } from "./FirmDetail.tsx";
import "./firms.css";
import { errorKey, firmLoginUrl, quotaUsage } from "./logic.ts";
import { PosterView } from "./poster/PosterView.tsx";
import { download, qrPng } from "./qr/png.ts";
import { useText } from "./useText.ts";

type Data = { status: "loading" } | { status: "error" } | ({ status: "ready" } & FirmsData);

/** Seçili firma (`id` null: yeni firma). `session` paneldeki formun kimliği. */
type Selection = { id: string | null; session: number } | null;
type Dialog = "poster" | "addAdmin" | "rotate" | null;

const LIST_ID = "fm-list-title";
/** Eklenen kişinin rolü (Yöneticiler ekranının formu). */
const FIRM_ADMIN = "firm_admin" as const;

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

/**
 * Firmalar & QR (#15): firma listesi (paket, kontenjan çubuğu, durum) ve detay paneli (masaüstünde sağda,
 * telefonda alt sayfa): QR, PNG, A4 afiş, adres ve firma kodu, alanlar, yetkililer, QR'ı yenile.
 */
export default function FirmsPage() {
  const { t, lang, text, number } = useText();
  const narrow = useNarrow();
  const [data, setData] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<Selection>(null);
  const [session, setSession] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [panelNotice, setPanelNotice] = useState("");
  const [rotateBusy, setRotateBusy] = useState(false);
  const [rotateError, setRotateError] = useState("");
  // Pencere kapandıktan sonra duyurulacak metin (açık modal pencere arkası ekran okuyucuya kapalı)
  const after = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadFirms()
      .then((d) => !cancelled && setData({ status: "ready", ...d }))
      .catch(() => !cancelled && setData({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (dialog || after.current === null) return;
    setPanelNotice(after.current);
    after.current = null;
  }, [dialog]);

  const header = (extra?: { count: number; quota: number }) => (
    <PageHeader
      title={t("admin.nav.firms")}
      eyebrow={
        extra ? t("admin.firms.summary", { count: extra.count, quota: number(extra.quota) }) : undefined
      }
      actions={
        data.status === "ready" ? (
          <Button
            variant="primary"
            aria-haspopup={narrow ? "dialog" : undefined}
            onClick={() => select(null)}
          >
            {t("admin.firms.new")}
          </Button>
        ) : null
      }
    />
  );

  function select(id: string | null) {
    const next = session + 1;
    setSession(next);
    setSelection({ id, session: next });
    setPanelNotice("");
  }

  if (data.status !== "ready") {
    return (
      <>
        {header()}
        {data.status === "loading" ? (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        ) : (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.firms.errors.load")}</p>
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

  const { firms, packages, active, firmAdmins, defaultCutoff } = data;
  const packageName = new Map(packages.map((p) => [p.id, text(p.name_i18n)]));
  // Masaüstünde seçim yoksa ilk firma gösterilir (tasarım); telefonda alt sayfa dokununca açılır
  const current: Selection = selection ?? (!narrow && firms[0] ? { id: firms[0].id, session: -1 } : null);
  const firm = current?.id ? (firms.find((f) => f.id === current.id) ?? null) : null;
  const editing = current !== null && (current.id === null || firm !== null);
  const totalQuota = firms.reduce((sum, f) => sum + f.quota, 0);

  const updateFirm = (row: FirmRow) =>
    setData((d) =>
      d.status !== "ready"
        ? d
        : {
            ...d,
            firms: (d.firms.some((f) => f.id === row.id)
              ? d.firms.map((f) => (f.id === row.id ? row : f))
              : [...d.firms, row]
            ).sort((a, b) => a.name.localeCompare(b.name, lang)),
            active: { ...d.active, [row.id]: d.active[row.id] ?? 0 },
          },
    );

  const onSaved = (row: FirmRow) => {
    const created = !firm;
    updateFirm(row);
    setSelection((s) => (s ? { ...s, id: row.id } : { id: row.id, session: -1 }));
    setPanelNotice(
      t(created ? "admin.firms.result.created" : "admin.firms.result.saved", { name: row.name }),
    );
  };

  const refreshAdmins = () =>
    loadFirms()
      .then((d) => setData((cur) => (cur.status === "ready" ? { ...cur, firmAdmins: d.firmAdmins } : cur)))
      .catch(() => undefined);

  async function savePng(f: FirmRow) {
    try {
      const blob = await qrPng(firmLoginUrl(tenant.domains, f.slug, f.qr_token), {
        logo: tenant.brand.favicon,
      });
      download(blob, `${f.slug}-qr.png`);
      setPanelNotice(t("admin.firms.poster.pngSaved"));
    } catch {
      setPanelNotice(t("admin.firms.poster.pngError"));
    }
  }

  async function runRotate() {
    if (!firm || rotateBusy) return;
    const oldCode = formatFirmCode(firm.short_code);
    setRotateBusy(true);
    setRotateError("");
    try {
      const r = await rotateQr(firm.id);
      updateFirm({ ...firm, ...r });
      after.current = t("admin.firms.rotate.done", { code: formatFirmCode(r.short_code), old: oldCode });
      setDialog(null);
    } catch (err) {
      setRotateError(t(errorKey(err)));
    } finally {
      setRotateBusy(false);
    }
  }

  const title = firm ? firm.name : t("admin.firms.newTitle");
  const detail =
    editing && current ? (
      <FirmDetail
        key={current.session}
        firm={firm}
        packages={packages}
        activeCount={firm ? (active[firm.id] ?? 0) : 0}
        defaultCutoff={defaultCutoff}
        admins={firm ? firmAdmins.filter((a) => a.firm_ids.includes(firm.id)) : []}
        notice={panelNotice}
        save={(v) => saveFirm(firm?.id ?? null, v)}
        onSaved={onSaved}
        onPng={() => firm && void savePng(firm)}
        onPoster={() => setDialog("poster")}
        onRotate={() => {
          setRotateError("");
          setDialog("rotate");
        }}
        onAddAdmin={() => setDialog("addAdmin")}
        onNotice={setPanelNotice}
        onLogo={(key) => firm && updateFirm({ ...firm, logo_path: key })}
      />
    ) : null;
  const eyebrow = firm ? (packageName.get(firm.package_id) ?? "") : t("admin.firms.newEyebrow");

  return (
    <>
      {header({ count: firms.length, quota: totalQuota })}
      <div className="fm-layout">
        <GlassCard padding="none" className="fm-list-card" aria-labelledby={LIST_ID}>
          <h2 id={LIST_ID} className="visually-hidden">
            {t("admin.firms.listTitle")}
          </h2>
          {firms.length ? (
            <ul className="fm-list">
              {firms.map((f) => {
                const count = active[f.id] ?? 0;
                const usage = quotaUsage(count, f.quota);
                const selected = editing && current?.id === f.id;
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      className="cma-row cma-row--interactive fm-item"
                      aria-pressed={narrow ? undefined : selected}
                      aria-haspopup={narrow ? "dialog" : undefined}
                      onClick={() => select(f.id)}
                    >
                      <Avatar name={f.name} locale={lang} />
                      <span className="fm-item__text">
                        <span className="fm-item__name">{f.name}</span>
                        <span className="fm-item__sub">
                          {packageName.get(f.package_id) ?? ""} · /{f.slug}
                        </span>
                      </span>
                      <span className="fm-item__quota">
                        <span className="fm-item__count">
                          {t("admin.firms.quotaText", { active: number(count), quota: number(f.quota) })}
                        </span>
                        <span className="fm-bar" aria-hidden="true">
                          <span
                            className={usage.full ? "fm-bar__fill fm-bar__fill--full" : "fm-bar__fill"}
                            style={{ width: `${usage.percent}%` }}
                          />
                        </span>
                      </span>
                      {f.is_active ? (
                        <StatusPill tone="success">{t("admin.firms.status.active")}</StatusPill>
                      ) : (
                        <StatusPill tone="neutral">{t("admin.firms.status.inactive")}</StatusPill>
                      )}
                      <span className="fm-item__chevron">
                        <ChevronIcon />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="secondary fm-empty">{t("admin.firms.empty")}</p>
          )}
        </GlassCard>

        {!narrow && detail ? (
          <aside className="fm-aside glass" aria-label={t("admin.firms.detail")}>
            <div className="fm-aside__head">
              <p className="fm-eyebrow">{eyebrow}</p>
              <h2 className="fm-aside__title">{title}</h2>
            </div>
            {detail}
          </aside>
        ) : null}
      </div>

      {narrow ? (
        <GlassPanel
          open={editing}
          onClose={() => setSelection(null)}
          title={title}
          closeLabel={t("common.close")}
          variant="sheet"
        >
          {detail}
        </GlassPanel>
      ) : null}

      <GlassPanel
        open={dialog === "poster" && firm !== null}
        onClose={() => setDialog(null)}
        title={firm ? t("admin.firms.poster.title", { firm: firm.name }) : ""}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
        className="fm-poster-panel"
      >
        {dialog === "poster" && firm ? (
          <PosterView firm={firm} onNotice={(m) => (after.current = m)} />
        ) : null}
      </GlassPanel>

      <GlassPanel
        open={dialog === "addAdmin" && firm !== null}
        onClose={() => setDialog(null)}
        title={t("admin.admins.form.titleFirm")}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
      >
        {dialog === "addAdmin" && firm ? (
          <AddForm
            role={FIRM_ADMIN}
            firms={firms.map((f) => ({ id: f.id, name: f.name }))}
            defaultFirmId={firm.id}
            onDone={(message) => {
              after.current = message;
              setDialog(null);
              void refreshAdmins();
            }}
          />
        ) : null}
      </GlassPanel>

      <ConfirmPanel
        open={dialog === "rotate" && firm !== null}
        narrow={narrow}
        title={t("admin.firms.rotate.confirmTitle")}
        body={
          firm
            ? t("admin.firms.rotate.confirmBody", { firm: firm.name, code: formatFirmCode(firm.short_code) })
            : ""
        }
        yesLabel={t("admin.firms.rotate.confirmYes")}
        busy={rotateBusy}
        error={rotateError}
        onConfirm={() => void runRotate()}
        onClose={() => setDialog(null)}
      />
    </>
  );
}
