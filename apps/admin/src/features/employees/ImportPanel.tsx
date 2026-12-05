import { Button, GlassPanel, StatusPill, type StatusTone } from "@cma/ui";
import type { EmployeeImportStatus } from "@cma/supabase";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { importEmployees } from "./api.ts";
import {
  groupImportResult,
  MAX_IMPORT_ROWS,
  cleanNames,
  toImportPayload,
  type ImportGroups,
  type ParsedRow,
  type ReportRow,
} from "./excel.ts";
import { downloadReport, headerAliases, readEmployeeFile } from "./excelIo.ts";
import { WarningIcon } from "./icons.tsx";
import { errorKey, maskedPhone } from "./logic.ts";
import { NameSplit, type Rename } from "./NameSplit.tsx";
import { useText } from "./useText.ts";

type Step =
  | { step: "reading" }
  /** Single name column (#101): the admin reviews the split before anything is sent. */
  | { step: "names"; rows: ParsedRow[]; error?: string }
  | { step: "checking"; count: number }
  | { step: "error"; message: string }
  | {
      step: "preview";
      rows: ParsedRow[];
      groups: ImportGroups;
      /** The names were reviewed first (single name column), so the preview can go back to them. */
      fullNameColumn: boolean;
      writeError?: string;
    }
  | { step: "writing"; rows: ParsedRow[]; groups: ImportGroups; fullNameColumn: boolean }
  | { step: "done"; groups: ImportGroups };

const ORDER: { status: EmployeeImportStatus; tone: StatusTone }[] = [
  { status: "insert", tone: "success" },
  { status: "reactivate", tone: "success" },
  { status: "exists", tone: "neutral" },
  { status: "duplicate", tone: "warning" },
  { status: "invalid", tone: "danger" },
  { status: "quota_exceeded", tone: "danger" },
];

const P = "admin.employees.import.";

/** One file's run: deactivated on close or when another file is chosen, so late answers are dropped. */
type Run = { active: boolean };

/**
 * Bulk add from Excel (#17). The file is read in the browser and the phone cell is cut to its last 4 digits;
 * `import_employees(dry_run = true)` previews the rows, and after confirmation the same rows are written in one
 * call (one transaction). Invalid rows and rows over the quota are listed separately and can be downloaded.
 * When first and last name share one column, the admin first reviews and corrects the split (#101); the
 * corrected rows are what is checked and written.
 */
export function ImportPanel({
  file,
  firmId,
  narrow,
  onClose,
  onDone,
}: {
  /** Seçilen dosya ve oturum; `null` ise pencere kapalı. */
  file: { file: File; session: number } | null;
  firmId: string;
  narrow: boolean;
  onClose: () => void;
  /** Yazma bitti: yazılan satırların özeti. */
  onDone: (groups: ImportGroups) => void;
}) {
  const { t, i18n } = useText();
  const [state, setState] = useState<Step>({ step: "reading" });
  const run = useRef<Run>({ active: false });
  /** Step heading that receives focus after the admin moves between the names and the preview. */
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);

  /**
   * Dry run of the rows. After a name review (`fullNameColumn`) a failure returns to the review with the
   * corrections kept; otherwise it ends in the error step.
   */
  async function check(rows: ParsedRow[], current: Run, { fullNameColumn }: { fullNameColumn: boolean }) {
    setState({ step: "checking", count: rows.length });
    try {
      const result = await importEmployees(firmId, toImportPayload(rows), true);
      if (current.active)
        setState({ step: "preview", rows, groups: groupImportResult(result, rows), fullNameColumn });
    } catch (err) {
      if (!current.active) return;
      const message = t(errorKey(err));
      setState(fullNameColumn ? { step: "names", rows, error: message } : { step: "error", message });
    }
  }

  useEffect(() => {
    if (!file) return;
    const current: Run = { active: true };
    run.current = current;
    const set = (s: Step) => current.active && setState(s);
    set({ step: "reading" });
    void (async () => {
      const parsed = await readEmployeeFile(file.file, headerAliases(i18n));
      if (!current.active) return;
      if (!parsed.ok) {
        set({ step: "error", message: t(`${P}errors.${parsed.error}`, { max: MAX_IMPORT_ROWS }) });
        return;
      }
      if (parsed.fullNameColumn) set({ step: "names", rows: parsed.rows });
      else await check(parsed.rows, current, { fullNameColumn: false });
    })();
    return () => {
      current.active = false;
    };
    // Yeni dosya (oturum) seçilince yeniden başlar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.session, firmId]);

  useEffect(() => {
    if (!focusHeading.current || !heading.current) return;
    focusHeading.current = false;
    heading.current.focus();
  });

  const rename: Rename = useCallback(
    (line, names) =>
      setState((s) =>
        s.step === "names"
          ? { ...s, rows: s.rows.map((r) => (r.line === line ? { ...r, ...names } : r)) }
          : s,
      ),
    [],
  );

  function confirmNames() {
    if (state.step !== "names") return;
    focusHeading.current = true;
    void check(state.rows.map(cleanNames), run.current, { fullNameColumn: true });
  }

  function editNames() {
    if (state.step !== "preview") return;
    focusHeading.current = true;
    setState({ step: "names", rows: state.rows });
  }

  async function write() {
    if (state.step !== "preview") return;
    const { rows, groups, fullNameColumn } = state;
    setState({ step: "writing", rows, groups, fullNameColumn });
    try {
      // Önizlemedeki satırların aynısı; sunucu yeniden denetler (kontenjan bu arada dolmuş olabilir)
      const result = await importEmployees(firmId, toImportPayload(rows), false);
      const final = groupImportResult(result, rows);
      setState({ step: "done", groups: final });
      onDone(final);
    } catch (err) {
      setState({ step: "preview", rows, groups, fullNameColumn, writeError: t(errorKey(err)) });
    }
  }

  const busy = state.step === "reading" || state.step === "checking" || state.step === "writing";
  const groups =
    state.step === "preview" || state.step === "writing" || state.step === "done" ? state.groups : null;

  const line = (r: ReportRow, reason?: string) => (
    <li key={r.line}>
      <span className="emp-import__line">{t(`${P}line`, { line: r.line })}</span>{" "}
      <span className="emp-import__who">
        {[r.first_name, r.last_name].filter(Boolean).join(" ") || t(`${P}noName`)}
        {r.last4 ? ` · ${maskedPhone(r.last4)}` : ""}
      </span>
      {reason ? <span className="emp-import__reason">{reason}</span> : null}
    </li>
  );

  const section = (key: string, rows: ReportRow[], reason?: (r: ReportRow) => string, tone = "") =>
    rows.length ? (
      <section className={`emp-import__section ${tone}`} aria-labelledby={`emp-import-${key}`}>
        <h4 id={`emp-import-${key}`} className="emp-import__title">
          {t(`${P}sections.${key}`, { count: rows.length })}
        </h4>
        <ul className="emp-import__rows">{rows.map((r) => line(r, reason?.(r)))}</ul>
      </section>
    ) : null;

  let body: ReactNode = null;
  if (state.step === "names") {
    body = (
      <>
        {file ? (
          <p className="secondary emp-import__file">{t(`${P}file`, { name: file.file.name })}</p>
        ) : null}
        <h3 ref={heading} tabIndex={-1} className="emp-import__heading">
          {t(`${P}names.title`)}
        </h3>
        <p className="emp-import__intro">{t(`${P}names.intro`)}</p>
        {state.error ? (
          <p role="alert" className="emp-error">
            {state.error}
          </p>
        ) : null}
        <NameSplit rows={state.rows} onRename={rename} />
      </>
    );
  } else if (state.step === "reading" || state.step === "checking") {
    body = (
      <p role="status" className="emp-import__progress">
        {state.step === "reading" ? t(`${P}reading`) : t(`${P}checking`, { count: state.count })}
      </p>
    );
  } else if (state.step === "error") {
    body = (
      <p role="alert" className="emp-error">
        {state.message}
      </p>
    );
  } else if (groups) {
    const skipped = groups.invalid.length + groups.duplicate.length + groups.quota_exceeded.length;
    body = (
      <>
        {file ? (
          <p className="secondary emp-import__file">{t(`${P}file`, { name: file.file.name })}</p>
        ) : null}
        <h3 ref={heading} tabIndex={-1} className="emp-import__heading">
          {t(state.step === "done" ? `${P}doneTitle` : `${P}previewTitle`)}
        </h3>
        {state.step === "preview" && state.fullNameColumn ? (
          <Button className="emp-import__edit-names" onClick={editNames}>
            {t(`${P}names.edit`)}
          </Button>
        ) : null}
        <ul className="emp-import__summary" aria-label={t(`${P}summaryLabel`)}>
          {ORDER.map(({ status, tone }) => (
            <li key={status}>
              <StatusPill tone={groups[status].length ? tone : "neutral"}>
                {t(`${P}summary.${status}`, { count: groups[status].length })}
              </StatusPill>
            </li>
          ))}
        </ul>
        <p role="status" className="emp-import__status">
          {state.step === "done"
            ? t(`${P}done`, { insert: groups.insert.length, reactivate: groups.reactivate.length })
            : state.step === "writing"
              ? t(`${P}writing`)
              : t(`${P}ready`, { count: groups.toWrite })}
        </p>
        {state.step === "preview" && state.writeError ? (
          <p role="alert" className="emp-error">
            {state.writeError}
          </p>
        ) : null}
        {groups.loginConflicts.length ? (
          <section className="emp-import__warning" aria-labelledby="emp-import-conflict">
            <span className="emp-import__warning-icon">
              <WarningIcon />
            </span>
            <div>
              <h4 id="emp-import-conflict" className="emp-import__title">
                {t(`${P}conflictTitle`, { count: groups.loginConflicts.length })}
              </h4>
              <p className="emp-import__warning-text">{t(`${P}conflictBody`)}</p>
              <ul className="emp-import__rows">{groups.loginConflicts.map((r) => line(r))}</ul>
            </div>
          </section>
        ) : null}
        {section("quota_exceeded", groups.quota_exceeded, undefined, "emp-import__section--danger")}
        {section(
          "invalid",
          groups.invalid,
          (r) => t(`${P}reason.invalid.${r.reason ?? "row"}`),
          "emp-import__section--danger",
        )}
        {section("duplicate", groups.duplicate)}
        {skipped && state.step !== "done" ? (
          <Button
            onClick={() => void downloadReport(t, groups, file?.file.name ?? "")}
            className="emp-import__report"
          >
            {t(`${P}report`)}
          </Button>
        ) : null}
        {groups.toWrite ? (
          <details className="emp-import__details">
            <summary>{t(`${P}sections.toWrite`, { count: groups.toWrite })}</summary>
            <ul className="emp-import__rows">
              {[...groups.insert, ...groups.reactivate].sort((a, b) => a.line - b.line).map((r) => line(r))}
            </ul>
          </details>
        ) : null}
      </>
    );
  }

  const canWrite = state.step === "preview" && state.groups.toWrite > 0;
  const footer = file ? (
    state.step === "names" ? (
      <>
        <Button onClick={onClose}>{t(`${P}cancel`)}</Button>
        <Button variant="primary" onClick={confirmNames}>
          {t(`${P}names.continue`)}
        </Button>
      </>
    ) : state.step === "done" || state.step === "error" || (state.step === "preview" && !canWrite) ? (
      <Button variant="primary" onClick={onClose}>
        {t(`${P}close`)}
      </Button>
    ) : (
      <>
        <Button onClick={onClose}>{t(`${P}cancel`)}</Button>
        <Button variant="primary" aria-disabled={busy || undefined} onClick={() => !busy && void write()}>
          {state.step === "writing" ? t(`${P}writing`) : t(`${P}confirm`, { count: groups?.toWrite ?? 0 })}
        </Button>
      </>
    )
  ) : null;

  return (
    <GlassPanel
      open={file !== null}
      onClose={onClose}
      title={t(`${P}title`)}
      closeLabel={t("common.close")}
      variant={narrow ? "sheet" : "side"}
      className="emp-import"
      footer={footer}
    >
      {file ? body : null}
    </GlassPanel>
  );
}
