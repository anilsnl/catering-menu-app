# "All firms" employee search and Excel name split review (#101, UI)

The database side is already on `main` (`search_employees`, prefix indexes, pgTAP). This PR covers the Employees
screen only; no migration. Decisions: open-questions 27 and 28.

## All firms (catering admin only)

1. The firm picker gets an "All firms" option (`?firma=tumu`). `Page.tsx` renders the header and picker once and
   swaps only the content below (`AllFirmsSearch` or `EmployeesScreen` with `header="page"`), so the picker keeps
   focus (WCAG 3.2.2); a status region announces the mode. Nothing per firm is loaded in the all-firms mode.
2. The search field sends its text to the URL (`&ara=`) after a 300 ms pause; the request follows the URL, so reload
   and Back keep the results. Below 2 normalized characters nothing is sent and the hint under the field applies.
3. `search_employees(query, 50, offset)`: results show the firm name, masked phone and an inactive badge. "Load more"
   requests the next 50 from the offset reached so far, skips rows already shown and moves focus to the first new
   row unless the user has moved on. Loading, empty and error (retry) states; the count is announced through
   `role="status"`. Retry and coming back to the results (Back, reload) focus the results heading.
4. A result links to `?firma=<firm>&calisan=<employee>`. `EmployeesScreen` opens that employee's edit panel once the
   firm has loaded, filters the list to them, and the page drops the one-shot `calisan` parameter.
5. The firm admin's "My employees" screen is unchanged: it never shows the option or calls the search.

## Excel with a single name column (both employee screens)

1. The parser keeps the original cell (`full_name`) and reports `fullNameColumn`. The default split stays: the last
   word is the last name.
2. Such a file opens a "names" step before any request: every row has first/last name fields; rows with more than two
   words, one word or an empty cell are flagged and listed first (50 rendered, the rest on request); the others are
   in a collapsed group that renders only when opened (up to 2,000 rows). The panel body is the scroll container,
   so a focused field never sits under the footer (WCAG 2.4.11).
3. "Continue" cleans the values (`renameRow`) and runs the dry run with them; the preview can go back to the names with
   the corrections kept. The write sends exactly the checked rows.

## Pure logic (Vitest)

- `search.ts`: `searchTerm` (minimum length after normalization), `appendPage` (dedupe, more-after-full-page),
  `openInFirmSearch`.
- `excel.ts`: `fullNameColumn` / `full_name`, `nameReview` (`many` / `single`), `renameRow`, payload without the cell.

## Tests

- e2e (`employees.spec.ts`): debounced search (one request for "yıl", none for one letter), firm names, URL and
  reload, 1,200 matches paged 50 at a time with request bodies and focus, empty, error and retry, opening a result
  in its firm and Back; name split review with request bodies of both dry runs and the write; single-word row;
  screenshots of every state; axe and 390 px. `myEmployees.spec.ts`: no all-firms mode for the firm admin.
- Mutations: dropping the name edits fails the request-body test; a minimum length of 1 fails `searchTerm`.
