import { Avatar, Button, GlassCard, SearchField, StatusPill } from "@cma/ui";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { searchEmployees } from "./api.ts";
import "./employees.css";
import { maskedPhone } from "./logic.ts";
import { SEARCH_DEBOUNCE_MS, appendPage, openInFirmSearch, searchTerm, type SearchHit } from "./search.ts";
import { useText } from "./useText.ts";

/** Results of one search term. `offset`: rows requested so far (the next page starts there). */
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

const HINT_ID = "emp-all-hint";
const RESULTS_TITLE_ID = "emp-all-results-title";

/**
 * "All firms" mode of the catering admin's Employees screen (#101): one search across every firm, run on the
 * server (`search_employees`) and paged, so no firm's full list is downloaded. A result links to the employee
 * in their firm's list, where the usual edit panel opens.
 */
export function AllFirmsSearch({
  title,
  eyebrow,
  picker,
  query,
  onQueryChange,
}: {
  title: string;
  eyebrow?: ReactNode;
  /** The firm picker in the header, with "All firms" selected. */
  picker: ReactNode;
  /** The search kept in the URL; the field updates it once typing pauses. */
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useText();
  const [text, setText] = useState(query);
  const [results, setResults] = useState<Results | null>(null);
  const [attempt, setAttempt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  /** After "Load more": index of the first new row, which receives focus. */
  const focusFrom = useRef<number | null>(null);
  const term = searchTerm(query);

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

  useEffect(() => {
    const from = focusFrom.current;
    if (from === null) return;
    focusFrom.current = null;
    (list.current?.querySelectorAll("a")[from] ?? resultsTitle.current)?.focus();
  });

  // Results of an older term are not shown: until the new ones arrive the search is "loading"
  const current = term && results?.term === term ? results : null;

  async function loadMore() {
    if (current?.status !== "ready" || current.more === "loading") return;
    const { term: forTerm, offset, hits } = current;
    const same = (r: Results | null): r is Extract<Results, { status: "ready" }> =>
      r?.term === forTerm && r.status === "ready";
    setResults((r) => (same(r) ? { ...r, more: "loading" } : r));
    try {
      const page = await searchEmployees(forTerm, offset);
      focusFrom.current = hits.length;
      setResults((r) =>
        same(r) ? { ...r, ...appendPage(r.hits, page), offset: r.offset + page.length, more: "idle" } : r,
      );
    } catch {
      setResults((r) => (same(r) ? { ...r, more: "error" } : r));
    }
  }

  let status = "";
  if (term && !current) status = t("admin.employees.allFirms.searching");
  else if (current?.status === "ready")
    status = !current.hits.length
      ? t("admin.employees.allFirms.empty", { query: term })
      : current.hasMore
        ? t("admin.employees.allFirms.showing", { shown: current.hits.length })
        : t("admin.employees.allFirms.found", { count: current.hits.length });

  return (
    <>
      <PageHeader
        title={title}
        eyebrow={eyebrow}
        actions={<div className="emp-header-actions">{picker}</div>}
      />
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
                <Button
                  onClick={() => {
                    setResults(null);
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t("common.retry")}
                </Button>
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
    </>
  );
}

/** A result: name, firm, masked phone, inactive badge and a link to the employee in their firm. */
function ResultRow({ hit }: { hit: SearchHit }) {
  const { t, lang, nameOf } = useText();
  const name = nameOf(hit);
  return (
    <li className={hit.is_active ? "emp-row" : "emp-row emp-row--inactive"}>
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
          to={openInFirmSearch(hit)}
          aria-label={t("admin.employees.allFirms.openLabel", { name, firm: hit.firm_name })}
        >
          {t("admin.employees.allFirms.open")}
        </Link>
      </span>
    </li>
  );
}
