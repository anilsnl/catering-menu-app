// Çıktı kapsamı ve seçenekleri adreste tutulur: önizleme bağlantısı paylaşılabilir, sayfa yenilenince
// kaybolmaz. Varsayılan kapsam "kapananlar" (açık soru 10: dökümler dalga dalga basılır).
import { clampStart } from "./labels.ts";

export type ScopeMode = "closed" | "all" | "selected";
export type Scope = { mode: ScopeMode; ids: string[] };

const MODE_PARAM: Record<ScopeMode, string> = { closed: "kapananlar", all: "tumu", selected: "secili" };

export function readScope(params: URLSearchParams): Scope {
  const raw = params.get("kapsam");
  const mode = (Object.keys(MODE_PARAM) as ScopeMode[]).find((m) => MODE_PARAM[m] === raw) ?? "closed";
  const ids =
    mode === "selected"
      ? (params.get("firma") ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  return { mode, ids };
}

/** Adres parametreleri; `null` = sil (varsayılan). */
export const scopeQuery = (s: Scope): Record<"kapsam" | "firma", string | null> => ({
  kapsam: s.mode === "closed" ? null : MODE_PARAM[s.mode],
  firma: s.mode === "selected" ? s.ids.join(",") : null,
});

type ScopeFirm = { firm_id: string; is_closed: boolean };

/** Kapsamdaki firmalar, verilen sırada (teslim sırası). */
export function scopeFirms<F extends ScopeFirm>(firms: readonly F[], s: Scope): F[] {
  if (s.mode === "all") return [...firms];
  if (s.mode === "closed") return firms.filter((f) => f.is_closed);
  const ids = new Set(s.ids);
  return firms.filter((f) => ids.has(f.firm_id));
}

/** RPC'nin `p_firm_ids` değeri: tümü için `null` (sunucu tüm aktif firmaları alır). */
export const rpcFirmIds = (firms: readonly ScopeFirm[], s: Scope): string[] | null =>
  s.mode === "all" ? null : scopeFirms(firms, s).map((f) => f.firm_id);

export type OutputOptions = {
  summary: boolean;
  packing: boolean;
  allergens: boolean;
  separators: boolean;
  /** Etiket başlangıç konumu (1–20); yoksa önceki basımdan önerilir. */
  start: number | null;
};

const off = (params: URLSearchParams, key: string) => params.get(key) === "0";

export function readOptions(params: URLSearchParams): OutputOptions {
  const raw = Number.parseInt(params.get("baslangic") ?? "", 10);
  return {
    summary: !off(params, "ozet"),
    packing: !off(params, "paket"),
    allergens: !off(params, "alerjen"),
    separators: !off(params, "ayirici"),
    start: Number.isFinite(raw) ? clampStart(raw) : null,
  };
}
