import { Button, GlassCard, Select } from "@cma/ui";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FIRM_PARAM, resolveFirm } from "../../layout/firmSelection.ts";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { countActiveEmployees, loadFirms } from "./api.ts";
import { EmployeesScreen } from "./EmployeesScreen.tsx";
import { useText } from "./useText.ts";

type Firms =
  { status: "loading" } | { status: "error" } | { status: "ready"; firms: { id: string; name: string }[] };

/**
 * Çalışanlar (#16), catering yöneticisi: firma seçilir (adreste `?firma=<id>`, firma detayından bu
 * bağlantıyla açılabilir), o firmanın çalışanları, kontenjanı ve çakışmaları yönetilir.
 */
export default function EmployeesPage() {
  const { t, fmt } = useText();
  const [params, setParams] = useSearchParams();
  const [firms, setFirms] = useState<Firms>({ status: "loading" });
  const [total, setTotal] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  const loadTotal = useCallback(() => {
    countActiveEmployees()
      .then(setTotal)
      .catch(() => setTotal(null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadFirms()
      .then((list) => !cancelled && setFirms({ status: "ready", firms: list }))
      .catch(() => !cancelled && setFirms({ status: "error" }));
    loadTotal();
    return () => {
      cancelled = true;
    };
  }, [attempt, loadTotal]);

  const list = firms.status === "ready" ? firms.firms : [];
  const firm = resolveFirm(list, params.get(FIRM_PARAM));
  const eyebrow =
    firms.status === "ready"
      ? [
          t("admin.employees.eyebrowFirms", { count: list.length, value: fmt.number(list.length) }),
          ...(total === null
            ? []
            : [t("admin.employees.eyebrowEmployees", { count: total, value: fmt.number(total) })]),
        ].join(" · ")
      : undefined;

  if (firms.status !== "ready") {
    return (
      <>
        <PageHeader title={t("admin.nav.employees")} />
        {firms.status === "error" ? (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.employees.errors.load")}</p>
            <Button
              onClick={() => {
                setFirms({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          </GlassCard>
        ) : (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        )}
      </>
    );
  }

  return (
    <EmployeesScreen
      mode="catering"
      title={t("admin.nav.employees")}
      eyebrow={eyebrow}
      firm={firm}
      onChanged={loadTotal}
      picker={
        list.length ? (
          <Select
            className="emp-firm-select"
            label={t("admin.employees.firmSelect")}
            options={list.map((f) => ({ value: f.id, label: f.name }))}
            value={firm?.id ?? ""}
            onChange={(e) =>
              setParams(
                (p) => {
                  const next = new URLSearchParams(p);
                  next.set(FIRM_PARAM, e.target.value);
                  return next;
                },
                { replace: true },
              )
            }
          />
        ) : null
      }
    />
  );
}
