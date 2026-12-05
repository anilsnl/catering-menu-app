import { useMemo } from "react";
import { useText as useBaseText } from "../../shared/useText.ts";
import type { AdminUser } from "./logic.ts";

/** Ortak metin kancası (`shared/useText.ts`) + yöneticiler ekranının biçimleri. */
export function useText() {
  const base = useBaseText();
  return useMemo(
    () => ({
      ...base,
      /** Ad yoksa e-posta. */
      nameOf: (u: Pick<AdminUser, "full_name" | "email">) => u.full_name?.trim() || u.email,
      /** "Son giriş: 4 Ara 2026 10:30" (tenant saat dilimi). */
      lastSignIn: (iso: string) =>
        base.t("admin.admins.lastSignIn", {
          date: base.fmt.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" }),
        }),
    }),
    [base],
  );
}
