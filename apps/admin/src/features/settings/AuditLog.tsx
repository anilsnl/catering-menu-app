import { Button } from "@cma/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { AUDIT_PAGE, loadAudit, loadNames, type Names } from "./api.ts";
import { actorName, buildLookups, describeEntry, type AuditEntry } from "./audit.ts";
import type { Text } from "./useText.ts";

type Data =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; entries: AuditEntry[]; names: Names; more: boolean };

/**
 * Değişiklik kaydı (#19): kim, ne zaman, ne değişti. Yönetici ekleme/çıkarma (#70) ve firma
 * ayarları da aynı kayıtta; hepsi okunur cümleye çevrilir. `refresh` değişince ilk sayfa yeniden yüklenir.
 */
export function AuditLog({ tx, refresh }: { tx: Text; refresh: number }) {
  const { t, lang } = tx;
  const ids = useId();
  const [data, setData] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadAudit(), loadNames(lang)])
      .then(([entries, names]) => {
        if (!cancelled) setData({ status: "ready", entries, names, more: entries.length === AUDIT_PAGE });
      })
      .catch(() => !cancelled && setData({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [refresh, attempt, lang]);

  const lookups = useMemo(
    () => (data.status === "ready" ? buildLookups({ ...data.names, entries: data.entries }) : null),
    [data],
  );

  async function more() {
    if (data.status !== "ready" || loadingMore) return;
    const last = data.entries[data.entries.length - 1];
    setLoadingMore(true);
    setMoreError("");
    try {
      const next = await loadAudit(last?.id);
      setData((d) =>
        d.status === "ready"
          ? { ...d, entries: [...d.entries, ...next], more: next.length === AUDIT_PAGE }
          : d,
      );
    } catch {
      setMoreError(t("admin.settings.audit.loadError"));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <>
      <div className="set-card-head">
        <div>
          <h2 id={`${ids}-title`} className="set-card-title">
            {t("admin.settings.audit.title")}
          </h2>
          <p className="secondary set-card-intro">{t("admin.settings.audit.intro")}</p>
        </div>
      </div>
      {data.status === "loading" ? (
        <p className="admin-loading" role="status">
          {t("common.loading")}
        </p>
      ) : data.status === "error" || !lookups ? (
        <div className="set-inline-error">
          <p role="alert">{t("admin.settings.audit.loadError")}</p>
          <Button
            onClick={() => {
              setData({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            {t("common.retry")}
          </Button>
        </div>
      ) : data.entries.length ? (
        <>
          <ul className="set-log" aria-labelledby={`${ids}-title`}>
            {data.entries.map((e) => {
              const d = describeEntry(e, lookups, tx.audit);
              return (
                <li key={e.id} className="set-log__item">
                  <p className="set-log__summary">{d.summary}</p>
                  <p className="secondary set-log__by">
                    {t("admin.settings.audit.by", {
                      name: actorName(e, lookups, tx.audit),
                      time: tx.dateTime(e.at),
                    })}
                  </p>
                  {d.fields.length ? (
                    <ul className="set-log__fields">
                      {d.fields.map((f) => (
                        <li key={f.label}>
                          <span className="set-log__label">{f.label}: </span>
                          <span className="set-log__old">{f.from}</span>
                          <span aria-hidden="true"> → </span>
                          <span className="visually-hidden">, {t("admin.settings.audit.newValue")}: </span>
                          <span className="set-log__new">{f.to}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {data.more ? (
            <div className="set-log__more">
              <Button onClick={() => void more()} aria-disabled={loadingMore || undefined}>
                {t(loadingMore ? "common.loading" : "admin.settings.audit.more")}
              </Button>
              <p role="alert" className="set-error">
                {moreError}
              </p>
            </div>
          ) : null}
        </>
      ) : (
        <p className="secondary">{t("admin.settings.audit.none")}</p>
      )}
    </>
  );
}
