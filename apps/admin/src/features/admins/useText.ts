import { createFormatters } from "@cma/i18n";
import { useTranslation } from "@cma/i18n/react";
import { useMemo } from "react";
import tenant from "virtual:tenant";
import type { AdminUser } from "./logic.ts";

/** Sözlük, aktif dil ve tarih biçimi (Intl, tenant saat dilimi). */
export function useText() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    const fmt = createFormatters(lang, tenant.timezone);
    return {
      t,
      lang,
      /** Ad yoksa e-posta. */
      nameOf: (u: Pick<AdminUser, "full_name" | "email">) => u.full_name?.trim() || u.email,
      /** "Davet bekliyor" ya da "Son giriş: 4 Ara 2026 10:30" (tenant saat dilimi). */
      lastSignIn: (iso: string) =>
        t("admin.admins.lastSignIn", {
          date: fmt.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" }),
        }),
    };
  }, [t, lang]);
}
