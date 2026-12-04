import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.tsx";
import { FIRM_PARAM, resolveFirm } from "./firmSelection.ts";

export type Firm = { id: string; name: string };

export type SelectedFirm = {
  /** Seçili firma; firma yetkilisi değilse (ya da hiç firması yoksa) `null`. */
  firm: Firm | null;
  /** Kişinin yetkili olduğu firmalar (RLS ile yalnızca kendi firmaları). */
  firms: readonly Firm[];
  /** Birden fazla firması var: kabukta firma seçici görünür, seçim adreste tutulur. */
  multiple: boolean;
  /** Adresteki ham değer (`?firma=`). */
  requested: string | null;
  /** Başka firmaya geçer; bulunulan bölüm ve diğer adres parametreleri korunur. */
  select: (firmId: string, options?: { replace?: boolean }) => void;
};

const NO_FIRMS: readonly Firm[] = [];

/**
 * Firma yetkilisinin seçili firması (#70). "Çalışanlarım" ve "Mutabakat" seçili firmayı buradan
 * okur. Seçim `?firma=<id>` olarak adreste; geçersiz ya da yetkisiz id ilk firmaya düşer. Sunucu
 * yetkiyi ayrıca denetler (RLS `app.firm_ids()`).
 */
export function useSelectedFirm(): SelectedFirm {
  const auth = useAuth();
  const [params, setParams] = useSearchParams();
  const firms = auth.status === "ready" && auth.role === "firm_admin" ? auth.firms : NO_FIRMS;
  const requested = params.get(FIRM_PARAM);
  return {
    firm: resolveFirm(firms, requested),
    firms,
    multiple: firms.length > 1,
    requested,
    select: (firmId, options) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.set(FIRM_PARAM, firmId);
          return next;
        },
        { replace: options?.replace },
      ),
  };
}
