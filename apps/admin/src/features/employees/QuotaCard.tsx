import { QuotaRing } from "@cma/ui";
import tenant from "virtual:tenant";
import { quotaState } from "./logic.ts";
import { useText } from "./useText.ts";

/**
 * Kontenjan halkası: `aktif / kontenjan`, kalan yer ve dolunca ne yapılacağı. Kontenjan veritabanında
 * zorunlu (trigger); bu kart yalnızca bilgi verir.
 */
export function QuotaCard({
  active,
  quota,
  mode,
  id,
}: {
  active: number;
  quota: number | null;
  mode: "catering" | "firm";
  /** Dolu mesajının kimliği (ekle düğmesi `aria-describedby` ile bağlanabilir). */
  id?: string;
}) {
  const { t, fmt } = useText();
  const q = quotaState(active, quota);
  if (!q || quota === null) {
    return <p className="secondary emp-quota emp-quota--unknown">{t("admin.employees.quota.unknown")}</p>;
  }
  const contact =
    mode === "firm"
      ? t("admin.employees.quota.contactFirm", { tenant: tenant.name })
      : t("admin.employees.quota.contactCatering");
  return (
    <div className="emp-quota">
      <QuotaRing
        label={t("admin.employees.quota.label")}
        value={active}
        max={quota}
        size={64}
        valueText={t("admin.employees.quota.valueText", { active, quota })}
        format={() => fmt.number(q.percent / 100, { style: "percent" })}
      />
      <div className="emp-quota__text">
        <span className="emp-quota__value" aria-hidden="true">
          {t("admin.employees.quota.value", { active, quota })}
        </span>
        <span id={id} className={q.full ? "emp-quota__full" : "secondary"}>
          {q.full
            ? `${t("admin.employees.quota.full")} ${contact}`
            : `${t("admin.employees.quota.remaining", { count: q.remaining })} · ${contact}`}
        </span>
      </div>
    </div>
  );
}
