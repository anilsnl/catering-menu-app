import { Button, GlassCard } from "@cma/ui";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { loadSettings } from "./api.ts";
import { AuditLog } from "./AuditLog.tsx";
import { monthOf, parseMonth, type Month } from "./calendar.ts";
import type { Settings } from "./form.ts";
import { DefaultsForm, PrivacyForm } from "./forms.tsx";
import { ServiceCalendar } from "./ServiceCalendar.tsx";
import "./settings.css";
import { useText } from "./useText.ts";

type Data = { status: "loading" } | { status: "error" } | { status: "ready"; settings: Settings };

/** Takvim günü, tenant saat diliminde. */
const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );

/** Ay adreste: `?ay=YYYY-MM` (yoksa bu ay). */
const MONTH_PARAM = "ay";

/**
 * Ayarlar (#19, yalnızca catering yöneticisi): servis takvimi, varsayılan iş günleri ve kapanış saati,
 * giriş güvenliği, KVKK bağlantısı ve saklama süresi, değişiklik kaydı. Kurallar veritabanında.
 */
export default function SettingsPage() {
  const tx = useText();
  const { t } = tx;
  const [params, setParams] = useSearchParams();
  const today = useMemo(() => todayIn(tenant.timezone), []);
  const month: Month = parseMonth(params.get(MONTH_PARAM)) ?? monthOf(today);

  const [data, setData] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [auditKey, setAuditKey] = useState(0);
  const changed = () => setAuditKey((n) => n + 1);

  useEffect(() => {
    let cancelled = false;
    loadSettings()
      .then((settings) => !cancelled && setData({ status: "ready", settings }))
      .catch(() => !cancelled && setData({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const setMonth = (m: Month) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set(MONTH_PARAM, m);
        return next;
      },
      { replace: true },
    );

  const header = <PageHeader title={t("admin.nav.settings")} eyebrow={t("admin.settings.eyebrow")} />;

  if (data.status !== "ready") {
    return (
      <>
        {header}
        {data.status === "loading" ? (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        ) : (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.settings.loadError")}</p>
            <Button
              onClick={() => {
                setData({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              {t("common.retry")}
            </Button>
          </GlassCard>
        )}
      </>
    );
  }

  const { settings } = data;
  const onSaved = (s: Settings) => {
    setData({ status: "ready", settings: s });
    changed();
  };

  return (
    <>
      {header}
      <div className="set-layout">
        <GlassCard
          padding="none"
          className="set-card set-card--calendar"
          aria-label={t("admin.settings.calendar.title")}
        >
          <ServiceCalendar
            tx={tx}
            month={month}
            onMonth={setMonth}
            workdays={settings.default_workdays}
            today={today}
            onChanged={changed}
          />
        </GlassCard>
        <div className="set-side">
          <GlassCard padding="none" className="set-card" aria-label={t("admin.settings.defaults.title")}>
            <DefaultsForm tx={tx} settings={settings} onSaved={onSaved} />
          </GlassCard>
          <GlassCard padding="none" className="set-card" aria-label={t("admin.settings.privacy.title")}>
            <PrivacyForm tx={tx} settings={settings} onSaved={onSaved} />
          </GlassCard>
        </div>
        <GlassCard
          padding="none"
          className="set-card set-card--audit"
          aria-label={t("admin.settings.audit.title")}
        >
          <AuditLog tx={tx} refresh={auditKey} />
        </GlassCard>
      </div>
    </>
  );
}
