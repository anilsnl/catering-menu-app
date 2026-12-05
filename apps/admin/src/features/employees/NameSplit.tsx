import { Button, TextField } from "@cma/ui";
import { memo, useEffect, useRef, useState } from "react";
import { nameReview, type ParsedRow } from "./excel.ts";
import { WarningIcon } from "./icons.tsx";
import { useText } from "./useText.ts";

export type Rename = (line: number, names: Partial<Pick<ParsedRow, "first_name" | "last_name">>) => void;

const N = "admin.employees.import.names.";
/**
 * Rows rendered at once in a group; the rest appear on request. A file can have 2,000 rows, and two given
 * names are common, so even the flagged group can be long (each row is two fields).
 */
const RENDER_LIMIT = 50;

const firstField = (row: ParsedRow) => `emp-name-${row.line}-first`;

/**
 * Review of a single name column (#101): each row's split into first and last name, editable before the rows
 * are checked and written. Rows whose split is a guess (more than two words, one word or none) come first and
 * are flagged; the others sit in a collapsed group whose fields render only once it is opened.
 */
export function NameSplit({ rows, onRename }: { rows: readonly ParsedRow[]; onRename: Rename }) {
  const { t } = useText();
  const flagged = rows.filter((r) => nameReview(r) !== null);
  const others = rows.filter((r) => nameReview(r) === null);
  const [allFlagged, setAllFlagged] = useState(flagged.length <= RENDER_LIMIT);
  const [othersOpen, setOthersOpen] = useState(flagged.length === 0 && others.length <= RENDER_LIMIT);
  /** After "Show the other rows", focus moves to the first row that appeared. */
  const focusRow = useRef<ParsedRow | null>(null);

  useEffect(() => {
    if (!focusRow.current) return;
    document.getElementById(firstField(focusRow.current))?.focus();
    focusRow.current = null;
  }, [allFlagged]);

  const shownFlagged = allFlagged ? flagged : flagged.slice(0, RENDER_LIMIT);
  const hidden = flagged.length - shownFlagged.length;

  return (
    <>
      {flagged.length ? (
        <section className="emp-import__section" aria-labelledby="emp-names-check">
          <h4 id="emp-names-check" className="emp-import__title">
            {t(`${N}check`, { count: flagged.length })}
          </h4>
          <ul className="emp-names">
            {shownFlagged.map((r) => (
              <NameRow key={r.line} row={r} onRename={onRename} />
            ))}
          </ul>
          {hidden ? (
            <Button
              className="emp-names__more"
              onClick={() => {
                focusRow.current = flagged[RENDER_LIMIT] ?? null;
                setAllFlagged(true);
              }}
            >
              {t(`${N}showFlagged`, { count: hidden })}
            </Button>
          ) : null}
        </section>
      ) : null}
      {others.length ? (
        <details
          className="emp-import__details"
          open={othersOpen}
          onToggle={(e) => setOthersOpen(e.currentTarget.open)}
        >
          <summary>{t(`${N}others`, { count: others.length })}</summary>
          {othersOpen ? (
            <ul className="emp-names">
              {others.map((r) => (
                <NameRow key={r.line} row={r} onRename={onRename} />
              ))}
            </ul>
          ) : null}
        </details>
      ) : null}
    </>
  );
}

/**
 * One row: the original cell as the group's name, then the two name fields. A flagged row's reason describes
 * both fields, so it is read when either is focused.
 */
const NameRow = memo(function NameRow({ row, onRename }: { row: ParsedRow; onRename: Rename }) {
  const { t } = useText();
  const review = nameReview(row);
  const id = `emp-name-${row.line}`;
  const note = review ? `${id}-note` : undefined;
  return (
    <li>
      <fieldset className="emp-name">
        <legend className="emp-name__legend">{t(`${N}row`, { line: row.line, name: row.full_name })}</legend>
        {review ? (
          <p id={note} className="emp-name__note">
            <WarningIcon />
            {t(`${N}${review}`)}
          </p>
        ) : null}
        <div className="emp-name__fields">
          <TextField
            id={firstField(row)}
            label={t("admin.employees.form.firstName")}
            aria-describedby={note}
            autoComplete="off"
            maxLength={80}
            value={row.first_name}
            onChange={(e) => onRename(row.line, { first_name: e.target.value })}
          />
          <TextField
            id={`${id}-last`}
            label={t("admin.employees.form.lastName")}
            aria-describedby={note}
            autoComplete="off"
            maxLength={80}
            value={row.last_name}
            onChange={(e) => onRename(row.line, { last_name: e.target.value })}
          />
        </div>
      </fieldset>
    </li>
  );
});
