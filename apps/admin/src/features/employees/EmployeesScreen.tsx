import { Button, GlassCard, GlassPanel, SearchField, SegmentedControl, useNarrow } from "@cma/ui";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import {
  anonymizeEmployee,
  createEmployee,
  loadFirmData,
  setEmployeeActive,
  updateEmployee,
  type FirmData,
} from "./api.ts";
import { ConfirmPanel } from "./ConfirmPanel.tsx";
import { ConflictBanner } from "./ConflictBanner.tsx";
import { EmployeeForm } from "./EmployeeForm.tsx";
import { EmployeeRow } from "./EmployeeRow.tsx";
import "./employees.css";
import { ExcelCard } from "./ExcelCard.tsx";
import { exportEmployees } from "./excelIo.ts";
import { DownloadIcon } from "./icons.tsx";
import { ImportPanel } from "./ImportPanel.tsx";
import {
  conflictsById,
  errorKey,
  filterEmployees,
  quotaState,
  sortEmployees,
  type Employee,
  type StatusFilter,
} from "./logic.ts";
import { QuotaCard } from "./QuotaCard.tsx";

import { useText } from "./useText.ts";

/** Yüklenen veri hangi firmanın: seçili firma değişince eski veri gösterilmez (yükleniyor). */
type Data =
  | { status: "loading" }
  | { status: "error"; firmId: string }
  | ({ status: "ready"; firmId: string } & FirmData);

type Confirm = { kind: "deactivate" | "anonymize"; employee: Employee };

/** Pencereler kapandıktan sonra: duyuru ve odak (açık modal pencerenin arkası ekran okuyucuya kapalı). */
type After = { notice?: string; alert?: string; focus?: () => HTMLElement | null };

/**
 * Who renders the page header. `screen` (firm admin): the screen renders the title and its own search field.
 * `page` (catering admin, #101): the page renders the header once, with the firm picker and this search
 * field, so the picker stays the same element when the page switches to "All firms" and keeps focus.
 */
type Header =
  | { header: "screen"; title: string; eyebrow?: ReactNode }
  | { header: "page"; query: string; onQueryChange: (query: string) => void };

const LIST_TITLE_ID = "emp-list-title";
const ADD_TITLE_ID = "emp-add-title";

/**
 * Çalışan yönetimi ekranı; catering yöneticisinin "Çalışanlar" (#16) ve firma yetkilisinin
 * "Çalışanlarım" (#25) sayfaları bunu kullanır. Bir seferde tek firma: liste, kontenjan, çakışmalar
 * ve Excel içe aktarma o firmaya göredir. Yetki veritabanında: yetkili yalnızca kendi firmasını okur ve
 * yazar, silemez; anonimleştirme yalnızca catering yöneticisinde.
 */
export function EmployeesScreen({
  mode,
  firm,
  onChanged,
  openEmployeeId,
  onEmployeeOpened,
  ...head
}: Header & {
  mode: "catering" | "firm";
  firm: { id: string; name: string } | null;
  /** Bir değişiklik kaydedildi (ör. başlıktaki toplamı yenilemek için). */
  onChanged?: () => void;
  /**
   * Employee to open in the edit panel once the firm's list has loaded (a link from the all-firms search,
   * #101). The list is filtered to them so their row is in view when the panel closes.
   */
  openEmployeeId?: string | null;
  /** The request was handled (or the employee is not in this firm); the caller drops it. */
  onEmployeeOpened?: () => void;
}) {
  const { t, i18n, lang, nameOf } = useText();
  const narrow = useNarrow();
  const firmId = firm?.id ?? null;

  const [data, setData] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [ownQuery, setOwnQuery] = useState("");
  const query = head.header === "page" ? head.query : ownQuery;
  const setQuery = head.header === "page" ? head.onQueryChange : setOwnQuery;
  const [status, setStatus] = useState<StatusFilter>("active");
  const [editing, setEditing] = useState<{ id: string; session: number } | null>(null);
  const [panelError, setPanelError] = useState("");
  const [panelBusy, setPanelBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [importing, setImporting] = useState<{ file: File; session: number } | null>(null);
  // Duyurular firmaya bağlı: firma değişince eskisi görünmez
  const [noticeOf, setNoticeOf] = useState({ firmId: "", text: "" });
  const [alertOf, setAlertOf] = useState({ firmId: "", text: "" });
  const notice = noticeOf.firmId === firmId ? noticeOf.text : "";
  const alert = alertOf.firmId === firmId ? alertOf.text : "";
  const setNotice = (text: string) => setNoticeOf({ firmId: firmId ?? "", text });
  const setAlert = (text: string) => setAlertOf({ firmId: firmId ?? "", text });
  const after = useRef<After | null>(null);
  // Pencere açmayan eylemlerde (satırdan "Aktif et") bekleyen duyuruyu uygulatmak için
  const [afterTick, setAfterTick] = useState(0);
  const listTitle = useRef<HTMLHeadingElement>(null);
  const currentFirm = useRef(firmId);

  const openRequested = useEffectEvent((employees: readonly Employee[]) => {
    if (!openEmployeeId) return;
    const e = employees.find((x) => x.id === openEmployeeId && !x.anonymized_at);
    if (e) {
      setQuery(`${e.first_name} ${e.last_name}`);
      setStatus(e.is_active ? "active" : "inactive");
      setEditing({ id: e.id, session: 1 });
      after.current = {
        focus: () =>
          document.querySelector<HTMLElement>(`[data-employee-id="${e.id}"] .emp-row__actions button`) ??
          listTitle.current,
      };
    } else {
      // Moved to another firm or anonymized since the search: say so instead of landing silently
      setAlert(t("admin.employees.errors.linkedNotFound"));
    }
    onEmployeeOpened?.();
  });

  // Firma değişince (firma seçici) liste, kontenjan ve çakışmalar o firmadan yeniden okunur
  useEffect(() => {
    currentFirm.current = firmId;
    if (!firmId) return;
    let cancelled = false;
    loadFirmData(firmId)
      .then((d) => {
        if (cancelled) return;
        setData({ status: "ready", firmId, ...d });
        openRequested(d.employees);
      })
      .catch(() => !cancelled && setData({ status: "error", firmId }));
    return () => {
      cancelled = true;
    };
  }, [firmId, attempt]);

  /** Değişiklikten sonra sessiz yenileme (yükleniyor durumu yok, odak kaybolmaz). */
  const refresh = useCallback(async () => {
    const id = currentFirm.current;
    if (!id) return;
    try {
      const d = await loadFirmData(id);
      if (currentFirm.current === id) setData({ status: "ready", firmId: id, ...d });
    } catch {
      // Liste eski haliyle kalır; bir sonraki yüklemede düzelir
    }
  }, []);

  // Pencereler kapandıysa bekleyen duyuruyu ve odağı uygula
  useEffect(() => {
    const a = after.current;
    if (!a || confirm || editing || importing) return;
    after.current = null;
    const firm = currentFirm.current ?? "";
    if (a.notice !== undefined) setNoticeOf({ firmId: firm, text: a.notice });
    if (a.alert !== undefined) setAlertOf({ firmId: firm, text: a.alert });
    a.focus?.()?.focus();
  }, [confirm, editing, importing, afterTick]);

  const ready = data.status === "ready" && data.firmId === firmId ? data : null;
  const employees = useMemo(() => (ready ? sortEmployees(ready.employees, lang) : []), [ready, lang]);
  const byId = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const conflicts = useMemo(() => conflictsById(ready?.conflicts ?? []), [ready]);
  const active = employees.filter((e) => e.is_active).length;
  const quota = ready?.firm?.quota ?? null;
  const q = quotaState(active, quota);
  const rows = filterEmployees(employees, { status, query });
  const editingEmployee = editing ? (byId.get(editing.id) ?? null) : null;
  const now = new Date();

  const header =
    head.header === "screen" ? (
      <PageHeader
        title={head.title}
        eyebrow={head.eyebrow}
        actions={
          <div className="emp-header-actions">
            <EmployeeSearchField value={query} onChange={setQuery} />
          </div>
        }
      />
    ) : null;

  const liveRegions = (
    <>
      <p role="status" className="emp-notice">
        {notice}
      </p>
      <p role="alert" className="emp-alert">
        {alert}
      </p>
    </>
  );

  if (!firm) {
    return (
      <>
        {head.header === "screen" ? <PageHeader title={head.title} eyebrow={head.eyebrow} /> : null}
        <GlassCard padding="md" className="admin-notice">
          <p>{t(mode === "catering" ? "admin.employees.noFirms" : "admin.employees.noFirm")}</p>
        </GlassCard>
      </>
    );
  }

  if (!ready) {
    return (
      <>
        {header}
        {data.status === "error" && data.firmId === firmId ? (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.employees.errors.load")}</p>
            <Button
              onClick={() => {
                setData({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          </GlassCard>
        ) : (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        )}
      </>
    );
  }

  /** Hata metni. Kontenjan hatasında ekrandaki kontenjan eskimiş olabilir: veri yenilenir. */
  const fail = (err: unknown) => {
    const key = errorKey(err);
    if (key.endsWith(".quota_exceeded")) void refresh();
    return t(key);
  };
  const focusRowOr = (id: string) => () =>
    document.querySelector<HTMLElement>(`[data-employee-id="${id}"] .emp-row__actions button:last-of-type`) ??
    listTitle.current;

  /** Kaydedilen değişiklikten sonra liste yenilenir; pencere ondan sonra kapanır ki odak doğru satıra gitsin. */
  const changed = async () => {
    onChanged?.();
    await refresh();
  };

  async function add(input: Parameters<typeof createEmployee>[1]) {
    setNotice("");
    try {
      await createEmployee(firm!.id, input);
    } catch (err) {
      return fail(err);
    }
    await changed();
    setNotice(t("admin.employees.result.added", { name: `${input.first_name} ${input.last_name}` }));
    return null;
  }

  async function save(e: Employee, input: Parameters<typeof updateEmployee>[1]) {
    try {
      await updateEmployee(e.id, input);
    } catch (err) {
      return fail(err);
    }
    await changed();
    after.current = {
      notice: t("admin.employees.result.updated", { name: `${input.first_name} ${input.last_name}` }),
    };
    setEditing(null);
    return null;
  }

  async function activate(e: Employee, fromPanel: boolean) {
    setNotice("");
    setAlert("");
    if (fromPanel) {
      setPanelBusy(true);
      setPanelError("");
    }
    try {
      await setEmployeeActive(e.id, true);
    } catch (err) {
      if (fromPanel) setPanelError(fail(err));
      else setAlert(fail(err));
      setPanelBusy(false);
      return;
    }
    await changed();
    setPanelBusy(false);
    after.current = {
      notice: t("admin.employees.result.activated", { name: nameOf(e) }),
      focus: focusRowOr(e.id),
    };
    if (fromPanel) setEditing(null);
    else setAfterTick((n) => n + 1);
  }

  async function runConfirm() {
    if (!confirm) return;
    const { kind, employee: e } = confirm;
    setConfirmBusy(true);
    setConfirmError("");
    try {
      if (kind === "deactivate") await setEmployeeActive(e.id, false);
      else await anonymizeEmployee(e.id);
    } catch (err) {
      setConfirmError(fail(err));
      setConfirmBusy(false);
      return;
    }
    await changed();
    setConfirmBusy(false);
    after.current = {
      notice:
        kind === "deactivate"
          ? t("admin.employees.result.deactivated", { name: nameOf(e) })
          : t("admin.employees.result.anonymized"),
      focus: focusRowOr(e.id),
    };
    setConfirm(null);
    setEditing(null);
  }

  const ask = (c: Confirm) => {
    setConfirmError("");
    setConfirmBusy(false);
    setConfirm(c);
  };

  const openEdit = (e: Employee) => {
    setPanelError("");
    setPanelBusy(false);
    setEditing({ id: e.id, session: (editing?.session ?? 0) + 1 });
  };

  const count = (s: StatusFilter) => filterEmployees(employees, { status: s, query }).length;
  const statusOptions = (["active", "inactive", "all"] as const).map((value) => ({
    value,
    label: t(`admin.employees.status.${value}`, { count: count(value) }),
  }));

  const blockedReason = q?.full
    ? t(mode === "firm" ? "admin.employees.form.fullFirm" : "admin.employees.form.fullCatering", {
        tenant: tenant.name,
      })
    : null;

  const confirmText =
    confirm?.kind === "anonymize"
      ? {
          title: t("admin.employees.confirm.anonymizeTitle"),
          body: t("admin.employees.confirm.anonymizeBody", { name: nameOf(confirm.employee) }),
          yes: t("admin.employees.confirm.anonymizeYes"),
        }
      : {
          title: t("admin.employees.confirm.deactivateTitle"),
          body: confirm
            ? t("admin.employees.confirm.deactivateBody", { name: nameOf(confirm.employee) })
            : "",
          yes: t("admin.employees.confirm.deactivateYes"),
        };

  return (
    <>
      {header}
      {liveRegions}

      <div className="emp-layout">
        <div className="emp-main">
          <ConflictBanner conflicts={ready.conflicts} employees={byId} onFix={openEdit} />

          <GlassCard padding="none" className="emp-list-card" aria-labelledby={LIST_TITLE_ID}>
            <div className="emp-list-head">
              <div className="emp-list-head__text">
                <h2 id={LIST_TITLE_ID} ref={listTitle} tabIndex={-1} className="emp-list-head__title">
                  {t("admin.employees.list.title")}
                </h2>
                <p className="secondary emp-list-head__count" role="status">
                  {t("admin.employees.list.count", { count: rows.length })}
                </p>
              </div>
              <Button
                iconStart={<DownloadIcon />}
                className="emp-export"
                onClick={() => {
                  setAlert("");
                  exportEmployees(i18n, rows, firm.name).catch(() =>
                    setAlert(t("admin.employees.errors.generic")),
                  );
                }}
              >
                {t("admin.employees.list.export")}
              </Button>
            </div>
            <SegmentedControl
              className="emp-status"
              label={t("admin.employees.status.label")}
              options={statusOptions}
              value={status}
              onChange={setStatus}
              layout={narrow ? "fill" : "inline"}
            />
            {rows.length ? (
              <ul className="emp-list">
                {rows.map((e) => (
                  <EmployeeRow
                    key={e.id}
                    employee={e}
                    conflict={conflicts.has(e.id)}
                    lastSelectedAt={ready.lastSelections.get(e.id)}
                    now={now}
                    onEdit={() => openEdit(e)}
                    onDeactivate={() => ask({ kind: "deactivate", employee: e })}
                    onActivate={() => void activate(e, false)}
                  />
                ))}
              </ul>
            ) : (
              <p className="secondary emp-empty">
                {t(employees.length ? "admin.employees.list.emptyFiltered" : "admin.employees.list.empty")}
              </p>
            )}
          </GlassCard>
        </div>

        <aside className="emp-aside glass" aria-labelledby={ADD_TITLE_ID}>
          <h2 id={ADD_TITLE_ID} className="emp-aside__title">
            {t("admin.employees.form.addTitle")}
          </h2>
          <QuotaCard active={active} quota={quota} mode={mode} />
          <EmployeeForm
            key={firm.id}
            idPrefix="emp-add"
            employees={employees}
            submitLabel={t("admin.employees.form.add")}
            blocked={blockedReason}
            onSubmit={add}
          />
          <ExcelCard
            idPrefix="emp"
            onFile={(file) => {
              setNotice("");
              setImporting({ file, session: (importing?.session ?? 0) + 1 });
            }}
          />
        </aside>
      </div>

      <GlassPanel
        open={editingEmployee !== null}
        onClose={() => setEditing(null)}
        title={t("admin.employees.form.editTitle")}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
      >
        {editing && editingEmployee ? (
          <div className="emp-edit">
            <EmployeeForm
              key={editing.session}
              idPrefix="emp-edit"
              initial={{
                firstName: editingEmployee.first_name,
                lastName: editingEmployee.last_name,
                last4: editingEmployee.phone_last4,
              }}
              employees={employees}
              exceptId={editingEmployee.id}
              submitLabel={t("admin.employees.form.save")}
              onSubmit={(input) => save(editingEmployee, input)}
            />
            <section className="emp-edit__section" aria-labelledby="emp-edit-state">
              <h3 id="emp-edit-state" className="emp-edit__title">
                {t("admin.employees.actions.title")}
              </h3>
              <p className="secondary">
                {t(
                  editingEmployee.is_active
                    ? "admin.employees.actions.isActive"
                    : "admin.employees.actions.isInactive",
                )}
              </p>
              {panelError ? (
                <p role="alert" className="emp-error">
                  {panelError}
                </p>
              ) : null}
              {editingEmployee.is_active ? (
                <Button
                  variant="destructive"
                  aria-haspopup="dialog"
                  onClick={() => ask({ kind: "deactivate", employee: editingEmployee })}
                >
                  {t("admin.employees.actions.deactivate")}
                </Button>
              ) : (
                <Button
                  aria-disabled={panelBusy || undefined}
                  onClick={() => !panelBusy && void activate(editingEmployee, true)}
                >
                  {t("admin.employees.actions.activate")}
                </Button>
              )}
            </section>
            {mode === "catering" ? (
              <section className="emp-edit__section" aria-labelledby="emp-edit-kvkk">
                <h3 id="emp-edit-kvkk" className="emp-edit__title">
                  {t("admin.employees.actions.kvkkTitle")}
                </h3>
                <p className="secondary">{t("admin.employees.actions.kvkkHint")}</p>
                <Button
                  variant="destructive"
                  aria-haspopup="dialog"
                  onClick={() => ask({ kind: "anonymize", employee: editingEmployee })}
                >
                  {t("admin.employees.actions.anonymize")}
                </Button>
              </section>
            ) : null}
          </div>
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

      <ImportPanel
        file={importing}
        firmId={firm.id}
        narrow={narrow}
        onClose={() => setImporting(null)}
        onDone={(g) => {
          after.current = {
            notice: t("admin.employees.result.imported", {
              insert: g.insert.length,
              reactivate: g.reactivate.length,
            }),
          };
          void changed();
        }}
      />
    </>
  );
}

/** The per-firm list's search (name or last 4 digits, filtered in the browser). */
export function EmployeeSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useText();
  return (
    <SearchField
      className="emp-search"
      label={t("admin.employees.search.label")}
      placeholder={t("admin.employees.search.placeholder")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
