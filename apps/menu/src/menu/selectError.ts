import type { SelectError } from "./WeekProvider.tsx";

/** Dictionary key of a selection error, shown where the choice was made (the page or the dish sheet). */
export function selectErrorKey(error: SelectError): string {
  return error === "unconfirmed" ? "menu.weekRefresh.unconfirmed" : `menu.errors.${error}`;
}
