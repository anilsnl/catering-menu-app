# Plan — Landing content management and Publish (#28)

Design: canvas `AdminLanding`. Rules: `docs/architecture.md › Data model › Landing publishing`, open-questions 15 (publish path: GitHub `workflow_dispatch`, #95).

## Decisions

- **Screen:** `apps/admin/src/features/landing/` (`/landing`, catering admin only; the section already existed in `navigation.ts`). The page is lazy-loaded (`features/registry.ts`). No schema change: the landing tables, RLS (`catering_admin_all`), `landing_status()` and `publish-landing` already exist.
- **Save model:** a saved change is written to the database; the site is rebuilt only by "Publish". After every save `landing_status()` is re-read; a trigger records the "unpublished changes" time and the header shows the status ("Unpublished changes" / "All changes are live" / "Not published yet") and the last publish time.
- **Content locale:** a segmented control in the header (tenant locales). Translatable fields (`*_i18n`) are edited in the selected locale and other locales are kept; an empty locale is not saved (it falls back to the default locale).
- **Slider:** 16:9, at most 6. A picked image goes through the shared module (`readImage` → `prepareImage({ bucket: "landing", aspect: 16/9 })` → `uploadImage`) and the row is inserted at the end right away. Title / subtitle of the selected image, reordering and deletion (with confirmation) sit below.
- **Featured dishes:** at most 8. "Pick from library" (active dishes, searchable; already featured dishes are disabled) → `dish_id`; name and image come from the dish and the title can optionally override it. "Upload custom image" → 4:3 (the site's card ratio) with a title required in the default locale (otherwise the card shows "Title missing"). An inactive dish is flagged on its card (it does not appear on the site).
- **Business cards:** at most 6; name (required), title (per locale), phone, email, "Message on WhatsApp" (requires a phone). Add / edit panel (side panel on desktop, bottom sheet on phones).
- **Contact and general:** slogan, WhatsApp number and preset message, address, map link (`https://` only), opening hours, client logos switch (`show_client_logos`, with a consent notice). Only changed columns are written.
- **Phone:** input is converted to E.164 (`phone.ts › toE164`): a single leading 0 or 10 digits without a country code → Turkey (+90, exactly 10 digits); international numbers with `+` or `00`. The database rejects anything that is not E.164 as well. The WhatsApp link is `https://wa.me/<number without plus>?text=<encodeURIComponent(message)>`; the form shows a preview of it.
- **Ordering:** no drag and drop; the selected item has "Move earlier" / "Move later" buttons (keyboard). At either end the button is `aria-disabled` (focus is not lost). A move rewrites positions as 0..n-1 and updates only rows whose position changed; the result is announced with `role="status"`.
- **Publish:** `supabase.functions.invoke("publish-landing")`, a POST without a body, authenticated by the session JWT. Responses: 202 started, 429 `retry_after` seconds, 502 build could not be triggered, 500 not configured, 401/403 unauthorized. The GitHub token and the deploy hook URL are function secrets only and never reach the client in any response.

## Out of scope (follow-up issues)

- **Preview** (landing components rendered with draft data). The landing is a static Astro site (#29) and is built from the published snapshot only; rendering the draft needs its own path (for example a preview page on the landing that renders draft content fetched with the admin's session, or a preview build). That is a separate piece of work with its own security review. "Open site" opens the live site in a new tab.
- **Social media links.** There is no column for them, they are not in the `AdminLanding` / `Landing` designs, and they need a schema change (column, change trigger, published snapshot) plus rendering on the landing (#29). Per the project rules the schema change and the UI go in separate PRs.

## Tests

- Vitest: `phone.ts` (E.164 conversion, display, wa.me), `form.ts` (changed columns only, validation, ordering, Publish response).
- Playwright (`e2e/landing.spec.ts`, desktop + 390 px): fields and status, general settings (body, E.164, wa.me), content locale, Publish (no body, Supabase origin only, no token/hook trace in responses or on the page; 429/502/500), slider upload (WebP 16:9, Safari JPEG fallback, keyboard ordering, confirmed deletion), featured (library picker, custom 4:3 image, title required), business card (E.164, no WhatsApp without a phone, edit/move/delete), empty content, firm manager 403, screen reader tree, axe, screenshots.
