# Deactivating a dish used on upcoming menus: admin choice dialog (#80, UI)

The database side is already on `main` (`dish_future_usage`, `deactivate_dish`, pgTAP). This PR covers the
Dishes screen only; no migration.

## Flow

1. When the admin turns "Active" off and saves (only active → inactive), the form first calls
   `dish_future_usage(dish)`.
2. No rows: a single `PATCH dishes` with `is_active: false`, as before.
3. Rows: open `DeactivateDialog` listing every affected menu day (date, package, published/draft, locked,
   number of employee choices), the total number of choices, a note about locked days, and the two options
   with their consequences. Focus starts on the non-destructive option ("Keep on menus").
4. On a choice: upload the photo if one was picked → `PATCH dishes` with the other fields (without
   `is_active`) → `deactivate_dish(dish, remove)`. The result sentence is announced through the page's
   `role="status"` region; focus moves to the dish card (now in the inactive section).
5. Closing the dialog saves nothing and returns focus to "Save". Errors are shown inside the dialog and can be
   retried; if the usage lookup fails, the form shows an error and nothing is saved.

## Pure logic (Vitest)

- `usageSummary(rows)`: menu days, choices, locked days, removable days and their choices.
- `deactivationMessage(t, dish, remove, result)`: sentence templates and plurals live in the dictionary.

## Tests

- e2e (`dishes.spec.ts`): dialog content, both options with request order and bodies, announcement, focus
  (card after a choice, "Save" after cancel), Escape and Close, error and retry, failed usage lookup, direct
  `PATCH` when there is no upcoming usage, axe, 390 px, screenshot.
- Mutation: sending `true` for "Keep on menus" makes the keep test fail.
