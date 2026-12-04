import { Button, GlassCard, GlassPanel } from "@cma/ui";
import { useEffect, useState } from "react";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { loadPackages, type Category, type PackageItem } from "./api.ts";
import { PackageCard } from "./PackageCard.tsx";
import { PackageEditor } from "./PackageEditor.tsx";
import "./packages.css";
import { useNarrow } from "./useNarrow.ts";
import { useText } from "./useText.ts";

type Data =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; categories: Category[]; packages: PackageItem[] };

/**
 * Düzenlenen paket. `session` düzenleyicinin kimliğidir: yeni paket kaydedilince `id` dolar ama
 * oturum aynı kalır (form ve "Kaydedildi" mesajı korunur).
 */
type Selection = { id: string | null; session: number } | null;

/** Paketler (#13): kapaklı kartlar, sağda (telefonda alt sayfa) paket ayarları. */
export default function PackagesPage() {
  const { t, text } = useText();
  const narrow = useNarrow();
  const [data, setData] = useState<Data>({ status: "loading" });
  const [selection, setSelection] = useState<Selection>(null);
  const [session, setSession] = useState(0);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadPackages()
      .then((d) => !cancelled && setData({ status: "ready", ...d }))
      .catch(() => !cancelled && setData({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const retry = () => {
    setData({ status: "loading" });
    setAttempt((n) => n + 1);
  };

  const select = (id: string | null) => {
    const next = session + 1;
    setSession(next);
    setSelection({ id, session: next });
    setNotice("");
  };

  const header = (
    <PageHeader
      title={t("admin.nav.packages")}
      eyebrow={t("admin.packages.eyebrow")}
      actions={
        data.status === "ready" ? (
          <Button variant="primary" onClick={() => select(null)}>
            {t("admin.packages.new")}
          </Button>
        ) : null
      }
    />
  );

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
            <p role="alert">{t("admin.packages.errors.load")}</p>
            <Button onClick={retry}>{t("common.retry")}</Button>
          </GlassCard>
        )}
      </>
    );
  }

  const { packages, categories } = data;
  // Masaüstünde seçim yoksa ilk paket gösterilir (tasarım); telefonda alt sayfa dokununca açılır
  const active: Selection =
    selection ?? (!narrow && packages[0] ? { id: packages[0].id, session: -1 } : null);
  const activePkg = active?.id ? (packages.find((p) => p.id === active.id) ?? null) : null;
  const editing = active !== null && (active.id === null || activePkg !== null);
  const title = activePkg
    ? t("admin.packages.panelTitle", { name: text(activePkg.name_i18n) })
    : t("admin.packages.newTitle");

  const onSaved = (pkg: PackageItem) => {
    setData((d) =>
      d.status !== "ready"
        ? d
        : {
            ...d,
            packages: d.packages.some((p) => p.id === pkg.id)
              ? d.packages.map((p) => (p.id === pkg.id ? pkg : p))
              : [...d.packages, pkg],
          },
    );
    setSelection((s) => (s ? { ...s, id: pkg.id } : { id: pkg.id, session: -1 }));
  };
  const onDeleted = (pkg: PackageItem) => {
    setData((d) =>
      d.status !== "ready" ? d : { ...d, packages: d.packages.filter((p) => p.id !== pkg.id) },
    );
    setSelection(null);
    setNotice(t("admin.packages.deleted", { name: text(pkg.name_i18n) }));
  };

  const editor =
    editing && active ? (
      <PackageEditor
        key={active.session}
        pkg={activePkg}
        categories={categories}
        onSaved={onSaved}
        onDeleted={onDeleted}
      />
    ) : null;

  return (
    <>
      {header}
      <p role="status" className="pk-page-notice">
        {notice}
      </p>
      <div className="pk-layout">
        {packages.length ? (
          <ul className="pk-grid" aria-label={t("admin.packages.listLabel")}>
            {packages.map((p, i) => (
              <PackageCard
                key={p.id}
                pkg={p}
                index={i}
                selected={editing && active?.id === p.id}
                onSelect={() => select(p.id)}
              />
            ))}
          </ul>
        ) : (
          <GlassCard padding="md" className="pk-empty">
            <p className="secondary">{t("admin.packages.empty")}</p>
          </GlassCard>
        )}
        {!narrow && editor ? (
          <aside className="pk-aside glass" aria-label={t("admin.packages.settings")}>
            <div className="pk-aside__head">
              <p className="pk-eyebrow">{t("admin.packages.settings")}</p>
              <h2 className="pk-aside__title">{title}</h2>
            </div>
            {editor}
          </aside>
        ) : null}
      </div>
      {narrow ? (
        <GlassPanel
          open={editing}
          onClose={() => setSelection(null)}
          title={title}
          closeLabel={t("common.close")}
          variant="sheet"
        >
          {editor}
        </GlassPanel>
      ) : null}
    </>
  );
}
