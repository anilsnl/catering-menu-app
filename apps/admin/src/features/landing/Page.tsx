import { Button, GlassCard, SegmentedControl } from "@cma/ui";
import { useCallback, useEffect, useState } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { useText } from "../../shared/useText.ts";
import { loadLanding, loadStatus, publishLanding, type LandingData } from "./api.ts";
import { ContactsSection } from "./ContactsSection.tsx";
import { FeaturedSection } from "./FeaturedSection.tsx";
import type { Status } from "./form.ts";
import { GeneralForm } from "./GeneralForm.tsx";
import "./landing.css";
import { NoticeLines, type Notice, type Tx } from "./parts.tsx";
import { SlidesSection } from "./SlidesSection.tsx";

const LOCALES = tenant.i18n.locales;
const SITE_URL = `https://${tenant.domains.root}/`;

type Data = { status: "loading" } | { status: "error" } | { status: "ready"; data: LandingData };

/**
 * Landing content (#28, catering admin only): slider, featured dishes, business cards, contact and
 * general settings. Saved changes stay in the database; the site is rebuilt by "Publish"
 * (Edge Function `publish-landing`). Authorization lives in RLS and in the function.
 */
export default function LandingPage() {
  const tx = useText();
  const { t } = tx;
  const [state, setState] = useState<Data>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [lang, setLang] = useState<string>(tenant.i18n.defaultLocale);

  useEffect(() => {
    let cancelled = false;
    loadLanding()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const patch = useCallback(
    (next: Partial<LandingData>) =>
      setState((s) => (s.status === "ready" ? { status: "ready", data: { ...s.data, ...next } } : s)),
    [],
  );

  // After every save the "unpublished changes" status is re-read from the server (a trigger writes it)
  const refreshStatus = useCallback(() => {
    loadStatus()
      .then((status) => patch({ status }))
      .catch(() => undefined);
  }, [patch]);

  const title = t("admin.landing.title");

  if (state.status !== "ready") {
    return (
      <>
        <PageHeader title={title} />
        {state.status === "loading" ? (
          <p className="admin-loading" role="status">
            {t("common.loading")}
          </p>
        ) : (
          <GlassCard padding="md" className="admin-notice">
            <p role="alert">{t("admin.landing.loadError")}</p>
            <Button
              onClick={() => {
                setState({ status: "loading" });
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

  const { data } = state;
  return (
    <>
      <PublishHeader
        tx={tx}
        title={title}
        status={data.status}
        lang={lang}
        onLang={setLang}
        onPublished={(status) => {
          patch({ status });
          refreshStatus();
        }}
      />
      <div className="lp-layout">
        <div className="lp-col lp-col--main">
          <SlidesSection
            tx={tx}
            lang={lang}
            slides={data.slides}
            onSlides={(slides) => patch({ slides })}
            onChanged={refreshStatus}
          />
          <FeaturedSection
            tx={tx}
            lang={lang}
            onLang={setLang}
            featured={data.featured}
            onFeatured={(featured) => patch({ featured })}
            onChanged={refreshStatus}
          />
        </div>
        <div className="lp-col lp-col--side">
          <ContactsSection
            tx={tx}
            lang={lang}
            contacts={data.contacts}
            onContacts={(contacts) => patch({ contacts })}
            onChanged={refreshStatus}
          />
          <GeneralForm
            tx={tx}
            lang={lang}
            settings={data.settings}
            onSaved={(settings) => {
              patch({ settings });
              refreshStatus();
            }}
          />
        </div>
      </div>
    </>
  );
}

/** Header: publish status, content locale, open site, Publish. */
function PublishHeader({
  tx,
  title,
  status,
  lang,
  onLang,
  onPublished,
}: {
  tx: Tx;
  title: string;
  status: Status;
  lang: string;
  onLang: (lang: string) => void;
  onPublished: (status: Status) => void;
}) {
  const { t, fmt, nativeName } = tx;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function publish() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const outcome = await publishLanding().catch(() => ({ kind: "error", key: "network" }) as const);
    setBusy(false);
    if (outcome.kind === "started") {
      onPublished({
        ...status,
        last_published_at: outcome.publishedAt ?? new Date().toISOString(),
        has_unpublished_changes: false,
      });
      setNotice({ kind: "status", text: t("admin.landing.publish.started") });
    } else if (outcome.kind === "tooSoon") {
      setNotice({ kind: "alert", text: t("admin.landing.publish.tooSoon", { seconds: outcome.seconds }) });
    } else {
      setNotice({ kind: "alert", text: t(`admin.landing.publish.errors.${outcome.key}`) });
    }
  }

  const state = !status.last_published_at ? "never" : status.has_unpublished_changes ? "pending" : "live";
  const eyebrow = (
    <span className="lp-state" data-state={state}>
      <span className="lp-state__dot" aria-hidden="true" />
      <span>
        {t(`admin.landing.state.${state}`)}
        {status.last_published_at
          ? ` · ${t("admin.landing.state.lastPublished", {
              date: fmt.date(new Date(status.last_published_at), { dateStyle: "medium", timeStyle: "short" }),
            })}`
          : ""}
      </span>
    </span>
  );

  return (
    <>
      <PageHeader
        title={title}
        eyebrow={eyebrow}
        actions={
          <>
            {LOCALES.length > 1 ? (
              <SegmentedControl
                label={t("admin.landing.contentLanguage")}
                value={lang}
                onChange={onLang}
                options={LOCALES.map((l) => ({ value: l, label: nativeName(l), lang: l }))}
              />
            ) : null}
            <a
              className="cma-btn cma-btn--secondary cma-btn--md"
              href={SITE_URL}
              target="_blank"
              rel="noopener"
            >
              {t("admin.landing.openSite")}
              <span className="visually-hidden"> {t("admin.landing.newTab")}</span>
            </a>
            <Button variant="primary" aria-disabled={busy || undefined} onClick={() => void publish()}>
              {t(busy ? "admin.landing.publish.busy" : "admin.landing.publish.button")}
            </Button>
          </>
        }
      />
      <NoticeLines notice={notice} className="lp-publish-notice" />
    </>
  );
}
