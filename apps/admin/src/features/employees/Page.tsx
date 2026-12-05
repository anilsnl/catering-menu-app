import { Button, GlassCard, Select } from "@cma/ui";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FIRM_PARAM, resolveFirm } from "../../layout/firmSelection.ts";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { AllFirmsSearch } from "./AllFirmsSearch.tsx";
import { countActiveEmployees, loadFirms } from "./api.ts";
import { EmployeesScreen } from "./EmployeesScreen.tsx";
import { ALL_FIRMS, EMPLOYEE_PARAM, SEARCH_PARAM } from "./search.ts";
import { useText } from "./useText.ts";

type Firms =
  { status: "loading" } | { status: "error" } | { status: "ready"; firms: { id: string; name: string }[] };

/**
 * Employees (#16), catering admin: pick a firm (`?firma=<id>` in the URL; the firm detail links here) to
 * manage its employees, quota and login conflicts. "All firms" (`?firma=tumu`, #101) searches every firm on
 * the server instead; a result opens in its firm with `?calisan=<id>`, which opens the edit panel once.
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
  const allFirms = params.get(FIRM_PARAM) === ALL_FIRMS && list.length > 0;
  const firm = allFirms ? null : resolveFirm(list, params.get(FIRM_PARAM));

  /** Updates some URL parameters in place (no history entry); `null` removes one. */
  const setParam = (name: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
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

  const picker = list.length ? (
    <Select
      className="emp-firm-select"
      label={t("admin.employees.firmSelect")}
      options={[
        { value: ALL_FIRMS, label: t("admin.employees.allFirms.option") },
        ...list.map((f) => ({ value: f.id, label: f.name })),
      ]}
      value={allFirms ? ALL_FIRMS : (firm?.id ?? "")}
      // A new firm or mode starts clean: the search and a pending employee link belong to the previous one
      onChange={(e) => setParams({ [FIRM_PARAM]: e.target.value }, { replace: true })}
    />
  ) : null;

  if (allFirms) {
    return (
      <AllFirmsSearch
        title={t("admin.nav.employees")}
        eyebrow={eyebrow}
        picker={picker}
        query={params.get(SEARCH_PARAM) ?? ""}
        onQueryChange={(query) => setParam(SEARCH_PARAM, query)}
      />
    );
  }

  return (
    <EmployeesScreen
      mode="catering"
      title={t("admin.nav.employees")}
      eyebrow={eyebrow}
      firm={firm}
      onChanged={loadTotal}
      picker={picker}
      openEmployeeId={params.get(EMPLOYEE_PARAM)}
      onEmployeeOpened={() => setParam(EMPLOYEE_PARAM, null)}
    />
  );
}
