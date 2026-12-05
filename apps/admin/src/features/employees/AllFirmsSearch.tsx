import { Avatar, Button, GlassCard, SearchField, StatusPill } from "@cma/ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { searchEmployees } from "./api.ts";
import "./employees.css";
import { maskedPhone } from "./logic.ts";
import {
  SEARCH_DEBOUNCE_MS,
  appendPage,
  employeeInFirmSearch,
  searchTerm,
  type SearchHit,
} from "./search.ts";
import { useText } from "./useText.ts";

/** Results of one search term. `offset`: rows received so far; the next page starts there. */
type Results =
  | { term: string; status: "error" }
  | {
      term: string;
      status: "ready";
      hits: SearchHit[];
      hasMore: boolean;
      offset: number;
      more: "idle" | "loading" | "error";
    };
type Ready = Extract<Results, { status: "ready" }>;

/**
 * Focus to move once the results of `term` are shown: the results heading (after Retry, or when the results
 * come back from the URL after Back or a reload) or the first row added by "Load more".
 */
type PendingFocus = { term: string; target: "heading" | number };

const HINT_ID = "emp-all-hint";
const RESULTS_TITLE_ID = "emp-all-results-title";

/**
 * "All firms" mode of the catering admin's Employees screen (#101): one search across every firm, run on the
 * server (`search_employees`) and paged, so no firm's full list is downloaded. A result links to the employee
 * in their firm's list, where the usual edit panel opens. The page renders the header and the firm picker.
 */
export function AllFirmsSearch({
  query,
  onQueryChange,
}: {
  /** The search kept in the URL; the field updates it once typing pauses. */
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t, fmt } = useText();
  // Seeded from the URL once: every URL update in this mode replaces the entry, and leaving the mode unmounts
  // this component, so `query` never changes under a mounted field except through the field itself.
  const [text, setText] = useState(query);
  const [results, setResults] = useState<Results | null>(null);
  const [attempt, setAttempt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const term = searchTerm(query);
  const pendingFocus = useRef<PendingFocus | null>(term ? { term, target: "heading" } : null);

  const commit = useEffectEvent((value: string) => onQueryChange(value));
  useEffect(() => {
    if (text === query) return;
    const timer = setTimeout(() => commit(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, query]);

  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    searchEmployees(term, 0).then(
      (page) => {
        if (!cancelled)
          setResults({ term, status: "ready", ...appendPage([], page), offset: page.length, more: "idle" });
      },
      () => {
        if (!cancelled) setResults({ term, status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [term, attempt]);

  // Results of an older term are not shown: until the new ones arrive the search is "loading"
  const current = term && results?.term === term ? results : null;

  // A pending focus move applies only to the results it was meant for, and only while the user has not moved
  // on (focus is still on the page body or inside the results card), so typing in the field is never
  // interrupted by a late page.
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    if (pending.term !== term) {
      pendingFocus.current = null;
      return;
    }
    if (!current || (current.status === "ready" && current.more === "loading")) return;
    pendingFocus.current = null;
    // A failed "Load more" keeps focus on its button, next to the error
    if (current.status === "ready" && current.more === "error") return;
    const active = document.activeElement;
    const card = resultsTitle.current?.closest("section");
    if (active && active !== document.body && !card?.contains(active)) return;
    const row =
      typeof pending.target === "number" ? list.current?.querySelectorAll("a")[pending.target] : null;
    (row ?? resultsTitle.current)?.focus();
  });

  async function loadMore() {
    if (current?.status !== "ready" || current.more === "loading") return;
    const { term: forTerm, offset, hits } = current;
    const same = (r: Results | null): r is Ready => r?.term === forTerm && r.status === "ready";
    pendingFocus.current = { term: forTerm, target: hits.length };
    setResults((r) => (same(r) ? { ...r, more: "loading" } : r));
    try {
      const page = await searchEmployees(forTerm, offset);
      setResults((r) =>
        same(r) ? { ...r, ...appendPage(r.hits, page), offset: r.offset + page.length, more: "idle" } : r,
      );
    } catch {
      setResults((r) => (same(r) ? { ...r, more: "error" } : r));
    }
  }

  function retry() {
    if (term) pendingFocus.current = { term, target: "heading" };
    setResults(null);
    setAttempt((n) => n + 1);
  }

  let status = "";
  if (term && !current) status = t("admin.employees.allFirms.searching");
  else if (current?.status === "ready") {
    const n = current.hits.length;
    status = !n
      ? t("admin.employees.allFirms.empty", { query: term })
      : t(current.hasMore ? "admin.employees.allFirms.showing" : "admin.employees.allFirms.found", {
          count: n,
          value: fmt.number(n),
        });
  }

  return (
    <div className="emp-all">
      <div className="emp-all__search">
        <SearchField
          label={t("admin.employees.allFirms.searchLabel")}
          placeholder={t("admin.employees.allFirms.placeholder")}
          aria-describedby={HINT_ID}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p id={HINT_ID} className="emp-all__hint">
          {t("admin.employees.allFirms.hint")}
        </p>
      </div>

      {term ? (
        <GlassCard padding="none" className="emp-list-card" aria-labelledby={RESULTS_TITLE_ID}>
          <div className="emp-list-head">
            <div className="emp-list-head__text">
              <h2 id={RESULTS_TITLE_ID} ref={resultsTitle} tabIndex={-1} className="emp-list-head__title">
                {t("admin.employees.allFirms.title")}
              </h2>
              <p className="secondary emp-list-head__count" role="status">
                {status}
              </p>
            </div>
          </div>
          {current?.status === "error" ? (
            <div className="emp-all__error">
              <p role="alert" className="emp-error">
                {t("admin.employees.allFirms.error")}
              </p>
              <Button onClick={retry}>{t("common.retry")}</Button>
            </div>
          ) : current?.hits.length ? (
            <>
              <ul className="emp-list" ref={list}>
                {current.hits.map((hit) => (
                  <ResultRow key={hit.id} hit={hit} />
                ))}
              </ul>
              {current.hasMore || current.more === "error" ? (
                <div className="emp-all__more">
                  {current.more === "error" ? (
                    <p role="alert" className="emp-error">
                      {t("admin.employees.allFirms.moreError")}
                    </p>
                  ) : null}
                  <Button
                    aria-disabled={current.more === "loading" || undefined}
                    onClick={() => void loadMore()}
                  >
                    {current.more === "loading"
                      ? t("admin.employees.allFirms.loadingMore")
                      : t("admin.employees.allFirms.more")}
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </GlassCard>
      ) : null}
    </div>
  );
}

/** A result: name, firm, masked phone, inactive badge and a link to the employee in their firm. */
function ResultRow({ hit }: { hit: SearchHit }) {
  const { t, lang, nameOf } = useText();
  const name = nameOf(hit);
  return (
    <li className={hit.is_active ? "emp-row emp-row--hit" : "emp-row emp-row--hit emp-row--inactive"}>
      <Avatar name={name} locale={lang} />
      <span className="emp-row__text">
        <span className="emp-row__name">{name}</span>
        <span className="emp-all__firm">{hit.firm_name}</span>
      </span>
      <span className="emp-row__meta">
        <span className="emp-row__phone">
          <span aria-hidden="true">{maskedPhone(hit.phone_last4)}</span>
          <span className="visually-hidden">
            {t("admin.employees.row.phone", { last4: hit.phone_last4 })}
          </span>
        </span>
        {hit.is_active ? null : <StatusPill tone="neutral">{t("admin.employees.row.inactive")}</StatusPill>}
      </span>
      <span className="emp-row__actions">
        <Link
          className="cma-btn cma-btn--secondary cma-btn--md"
          to={employeeInFirmSearch(hit)}
          aria-label={t("admin.employees.allFirms.openLabel", { name, firm: hit.firm_name })}
        >
          {t("admin.employees.allFirms.open")}
        </Link>
      </span>
    </li>
  );
}
