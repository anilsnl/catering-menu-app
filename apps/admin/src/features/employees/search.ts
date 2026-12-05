// Cross-firm employee search (#101): the catering admin's "All firms" mode on the Employees screen. The
// search runs on the server (`search_employees`): a prefix match on first or last name across firms, capped
// and paged. Authorization is in the function; the firm admin's screen never uses this mode.
import { FIRM_PARAM } from "../../layout/firmSelection.ts";
import { normalizeName, type Employee } from "./logic.ts";

/** `?firma=` value of the "All firms" mode (a user-facing URL, so it stays Turkish). */
export const ALL_FIRMS = "tumu";
/** Query parameter holding the all-firms search text, so a reload or Back keeps the results. */
export const SEARCH_PARAM = "ara";
/** Query parameter that opens an employee's edit panel in their firm's list. */
export const EMPLOYEE_PARAM = "calisan";

/** The server ignores shorter queries (after `normalize_name`). */
export const SEARCH_MIN_LENGTH = 2;
/** Rows per request; the server caps a page at 100. */
export const SEARCH_PAGE_SIZE = 50;
/** Typing pause before a search is sent. */
export const SEARCH_DEBOUNCE_MS = 300;

/** A `search_employees` row: the employee and their firm's name (anonymized employees are never returned). */
export type SearchHit = Employee & { firm_name: string };

/** The text to send, or `null` while it is too short to search. */
export function searchTerm(text: string): string | null {
  const term = text.replace(/\s+/g, " ").trim();
  return normalizeName(term).length >= SEARCH_MIN_LENGTH ? term : null;
}

/**
 * Appends the next page. Rows already shown are skipped: an employee added or renamed between requests can
 * shift the offset. A full page means there may be more.
 */
export function appendPage(
  shown: readonly SearchHit[],
  page: readonly SearchHit[],
): { hits: SearchHit[]; hasMore: boolean } {
  const ids = new Set(shown.map((h) => h.id));
  return {
    hits: [...shown, ...page.filter((h) => !ids.has(h.id))],
    hasMore: page.length === SEARCH_PAGE_SIZE,
  };
}

/** Query string of the link to an employee in their firm's list, where their edit panel opens. */
export const employeeInFirmSearch = (hit: Pick<SearchHit, "id" | "firm_id">) =>
  `?${new URLSearchParams({ [FIRM_PARAM]: hit.firm_id, [EMPLOYEE_PARAM]: hit.id })}`;
