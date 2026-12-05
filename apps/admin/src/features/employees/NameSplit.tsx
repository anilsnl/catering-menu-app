import { TextField } from "@cma/ui";
import { memo, useState } from "react";
import { nameReview, type ParsedRow } from "./excel.ts";
import { WarningIcon } from "./icons.tsx";
import { useText } from "./useText.ts";

export type Rename = (line: number, names: Partial<Pick<ParsedRow, "first_name" | "last_name">>) => void;

const N = "admin.employees.import.names.";
/** Without flagged rows the other rows start open, unless there are too many to render at once. */
const OPEN_LIMIT = 50;

/**
 * Review of a single name column (#101): each row's split into first and last name, editable before the rows
 * are checked and written. Rows whose split is a guess (more than two words, or only one) come first and are
 * flagged; the others sit in a collapsed group whose fields render only once it is opened, since a file can
 * have up to 2,000 rows.
 */
export function NameSplit({ rows, onRename }: { rows: readonly ParsedRow[]; onRename: Rename }) {
  const { t } = useText();
  const flagged = rows.filter((r) => nameReview(r) !== null);
  const others = rows.filter((r) => nameReview(r) === null);
  const [othersOpen, setOthersOpen] = useState(flagged.length === 0 && others.length <= OPEN_LIMIT);

  return (
    <>
      {flagged.length ? (
        <section className="emp-import__section" aria-labelledby="emp-names-check">
          <h3 id="emp-names-check" className="emp-import__title">
            {t(`${N}check`, { count: flagged.length })}
          </h3>
          <ul className="emp-names">
            {flagged.map((r) => (
              <NameRow key={r.line} row={r} onRename={onRename} />
            ))}
          </ul>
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

/** One row: the original cell as the group's name, the reason it is flagged, and the two name fields. */
const NameRow = memo(function NameRow({ row, onRename }: { row: ParsedRow; onRename: Rename }) {
  const { t } = useText();
  const review = nameReview(row);
  const id = `emp-name-${row.line}`;
  return (
    <li>
      <fieldset className="emp-name" aria-describedby={review ? `${id}-note` : undefined}>
        <legend className="emp-name__legend">{t(`${N}row`, { line: row.line, name: row.full_name })}</legend>
        {review ? (
          <p id={`${id}-note`} className="emp-name__note">
            <WarningIcon />
            {t(`${N}${review}`)}
          </p>
        ) : null}
        <div className="emp-name__fields">
          <TextField
            id={`${id}-first`}
            label={t("admin.employees.form.firstName")}
            autoComplete="off"
            maxLength={80}
            value={row.first_name}
            onChange={(e) => onRename(row.line, { first_name: e.target.value })}
          />
          <TextField
            id={`${id}-last`}
            label={t("admin.employees.form.lastName")}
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
