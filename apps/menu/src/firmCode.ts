// Firma koduyla giriş (#77): kod → firmanın normal giriş ekranı (`/<slug>?q=<qr>`). Giriş ekranı token'ı
// cihazda saklar ve adresten siler; sonrası QR'la açılışla aynı.
import type { FirmCodeLogin } from "@cma/supabase";
import type { useTranslation } from "@cma/i18n/react";
import { formatCountdown } from "./session.ts";

type T = ReturnType<typeof useTranslation>["t"];

export const loginPath = (slug: string, qr: string) =>
  `/${encodeURIComponent(slug)}?${new URLSearchParams({ q: qr })}`;

/** Başarısız çözümlemenin kullanıcı metni (form içinde, tek satır). */
export function codeErrorMessage(t: T, r: Exclude<FirmCodeLogin, { ok: true }>): string {
  switch (r.error) {
    case "inactive":
      return `${t("menu.firm.inactiveTitle", { firm: r.firm.name })}. ${t("menu.firm.inactiveBody")}`;
    case "locked":
      return t("menu.code.locked", { time: formatCountdown(r.retry_after) });
    default:
      return t("menu.code.invalid");
  }
}
