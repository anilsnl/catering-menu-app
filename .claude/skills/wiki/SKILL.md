---
name: wiki
description: Use when the owner or a customer provides new requirements, decisions or answers; when a question about the project could be answered from knowledge/; when a change makes a documented fact stale; or at the end of a milestone. Covers the ingest, query and lint operations of the project's LLM wiki.
---

# Project wiki (`knowledge/`)

- `knowledge/raw/YYYY-MM-DD-<topic>.md`: immutable sources. Quote the owner's or customer's words verbatim (Turkish
  stays Turkish) and add an English summary. Never edit an existing raw file; add a new one.
- `knowledge/wiki/`: pages maintained by the LLM, in English. `index.md` (one line per page), `log.md` (dated log of
  every operation, newest last), `overview.md`, `glossary.md` (Turkish domain terms → English names used in code),
  `roles.md`, `tenancy.md`, `i18n.md`, `open-questions.md` (numbered table; decisions recorded with the source).

## Ingest (new source)

1. Write the raw file.
2. Update the affected pages; create a page when a topic has no home. Every decision cites its raw source.
3. Contradictions or unanswered points → new rows in `open-questions.md`; answered rows get "**Decision:** … Source: …".
4. Update `index.md` and append to `log.md`.
5. Turn each decision that needs work into a GitHub issue with acceptance criteria and link it from the row.

## Query

Answer from the wiki first and cite the page; check the code when the question is about current behaviour. If the
answer has lasting value and is not written down, propose a new page to the owner.

## Lint (end of milestone, or when asked)

Check broken links, facts that differ from the code (`docs/architecture.md` is the technical counterpart), stale open
questions and missing index entries. Fix them in one PR and log it.

## With code changes

If a change makes a wiki fact stale, update the page in the same PR and add a `log.md` line:
`- #<issue> <short title> (PR): <what changed, which pages>.`
