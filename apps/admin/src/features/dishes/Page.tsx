// Yemek kütüphanesi (#12): fotoğraflı kart grid'i, kategori filtresi, Türkçe karakterden bağımsız
// arama, yan panelde ekle/düzenle, pasife alma. Tasarım: AdminYemekler artboard.
import { Button, Chip, GlassCard, GlassPanel, SearchField, useNarrow } from "@cma/ui";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import tenant from "virtual:tenant";
import { PageHeader } from "../../layout/PageHeader.tsx";
import { loadLibrary, type Library } from "./api.ts";
import { DishCard } from "./DishCard.tsx";
import { DishForm, type Busy } from "./DishForm.tsx";
import "./dishes.css";
import { filterDishes, lastUsedLabel, splitByStatus, todayIn, type DishRow } from "./logic.ts";
import { useText } from "../../shared/useText.ts";

type Load = { status: "loading" } | { status: "error" } | ({ status: "ready" } & Library);
type Panel = { dish: DishRow | null; seq: number } | null;

function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export default function DishesPage() {
  const { t, lang, text } = useText();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState<Busy>(null);
  // Kaydedilen yemeğin kartı: panel kapanınca odak ona döner (pasife alınca kart başka bölüme taşınır)
  const focusDish = useRef<string | null>(null);
  const [notice, setNotice] = useState("");
  const formId = useId();
  const narrow = useNarrow();
  const today = todayIn(tenant.timezone);

  const reload = useCallback(() => {
    setLoad({ status: "loading" });
    loadLibrary()
      .then((lib) => setLoad({ status: "ready", ...lib }))
      .catch(() => setLoad({ status: "error" }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadLibrary()
      .then((lib) => !cancelled && setLoad({ status: "ready", ...lib }))
      .catch(() => !cancelled && setLoad({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = load.status === "ready" ? load : null;
  const sorted = useMemo(
    () =>
      ready ? [...ready.dishes].sort((a, b) => text(a.name_i18n).localeCompare(text(b.name_i18n), lang)) : [],
    [ready, text, lang],
  );
  const shown = useMemo(() => filterDishes(sorted, { categoryId, query }), [sorted, categoryId, query]);
  const { active, inactive } = splitByStatus(shown);

  const categoryName = (id: number) => {
    const c = ready?.categories.find((x) => x.id === id);
    return c ? text(c.name_i18n) : "";
  };
  const lastUsed = (id: string) => {
    const day = ready?.lastUsed.get(id);
    return day
      ? t("admin.dishes.lastUsed", { when: lastUsedLabel(day, today, lang) })
      : t("admin.dishes.neverUsed");
  };
  const futureDay = (id: string | undefined) => {
    const day = id ? ready?.lastUsed.get(id) : undefined;
    if (!day || day < today) return null;
    return new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`),
    );
  };

  const open = (dish: DishRow | null) => {
    setNotice("");
    setPanel({ dish, seq: (panel?.seq ?? 0) + 1 });
  };

  useEffect(() => {
    if (panel || !focusDish.current) return;
    document.querySelector<HTMLElement>(`[data-dish-id="${CSS.escape(focusDish.current)}"]`)?.focus();
    focusDish.current = null;
  });

  /**
   * Panel kapandı. Paneldeki pasife alma penceresinin (#80) `close` olayı React ağacında panelin `onClose`'una
   * da kabarır: panel hâlâ açıksa yok sayılır. Odak paneli açan karta döner.
   */
  function closePanel() {
    if (document.querySelector<HTMLDialogElement>("dialog.dishes-panel")?.open) return;
    focusDish.current = panel?.dish?.id ?? null;
    setPanel(null);
  }

  function onSaved(saved: DishRow, isNew: boolean, message?: string) {
    setLoad((l) =>
      l.status === "ready" ? { ...l, dishes: [...l.dishes.filter((d) => d.id !== saved.id), saved] } : l,
    );
    focusDish.current = saved.id;
    setPanel(null);
    setNotice(
      message ?? t(isNew ? "admin.dishes.added" : "admin.dishes.saved", { dish: text(saved.name_i18n) }),
    );
  }

  const grid = (list: DishRow[]) => (
    <ul className="dishes-grid">
      {list.map((d) => (
        <DishCard
          key={d.id}
          dish={d}
          categoryName={categoryName(d.category_id)}
          lastUsed={lastUsed(d.id)}
          onOpen={() => open(d)}
        />
      ))}
    </ul>
  );

  return (
    <div className="dishes-page">
      <PageHeader
        title={t("admin.dishes.title")}
        eyebrow={
          ready
            ? t("admin.dishes.summary", { count: ready.dishes.length, categories: ready.categories.length })
            : undefined
        }
        actions={
          <>
            <SearchField
              label={t("admin.dishes.search")}
              placeholder={t("admin.dishes.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              className="dishes-search"
            />
            <Button variant="primary" iconStart={<PlusIcon />} onClick={() => open(null)} disabled={!ready}>
              {t("admin.dishes.add")}
            </Button>
          </>
        }
      />

      {load.status === "loading" ? (
        <p className="admin-loading" role="status">
          {t("common.loading")}
        </p>
      ) : null}

      {load.status === "error" ? (
        <GlassCard padding="md" className="admin-notice">
          <p role="alert">{t("admin.dishes.loadError")}</p>
          <Button onClick={reload}>{t("common.retry")}</Button>
        </GlassCard>
      ) : null}

      {ready ? (
        <>
          <div role="group" aria-label={t("admin.dishes.categoryFilter")} className="dishes-filter">
            <Chip selected={categoryId === null} onClick={() => setCategoryId(null)}>
              {t("admin.dishes.all")}
            </Chip>
            {ready.categories.map((c) => (
              <Chip key={c.id} selected={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
                {text(c.name_i18n)}
              </Chip>
            ))}
          </div>

          <p role="status" className="visually-hidden">
            {query || categoryId !== null ? t("admin.dishes.results", { count: shown.length }) : ""}
          </p>

          {ready.dishes.length === 0 ? (
            <GlassCard padding="md" className="admin-notice">
              <p className="secondary">{t("admin.dishes.empty")}</p>
            </GlassCard>
          ) : shown.length === 0 ? (
            <p className="dishes-empty">{t("admin.dishes.noResults")}</p>
          ) : null}

          {active.length ? (
            <section aria-label={t("admin.dishes.activeSection")}>{grid(active)}</section>
          ) : null}

          {inactive.length ? (
            <section className="dishes-inactive" aria-labelledby={`${formId}-inactive`}>
              <div className="dishes-inactive__head">
                <h2 id={`${formId}-inactive`} className="dishes-inactive__title">
                  {t("admin.dishes.inactiveSection")}
                </h2>
                <p className="dishes-inactive__note">{t("admin.dishes.inactiveNote")}</p>
              </div>
              {grid(inactive)}
            </section>
          ) : null}
        </>
      ) : null}

      <p role="status" className="dishes-notice">
        {notice}
      </p>

      {ready ? (
        <GlassPanel
          open={panel !== null}
          onClose={closePanel}
          title={t(panel?.dish ? "admin.dishes.form.editTitle" : "admin.dishes.form.newTitle")}
          closeLabel={t("common.close")}
          variant={narrow ? "sheet" : "side"}
          className="dishes-panel"
          footer={
            <>
              <p role="status" className="dishes-busy">
                {busy === "upload" ? t("admin.dishes.photo.uploading") : ""}
              </p>
              <Button type="submit" form={formId} variant="primary" size="lg" block disabled={busy !== null}>
                {busy
                  ? t("admin.dishes.form.saving")
                  : t(panel?.dish ? "admin.dishes.form.submitEdit" : "admin.dishes.form.submitNew")}
              </Button>
            </>
          }
        >
          {panel ? (
            <DishForm
              key={panel.seq}
              formId={formId}
              dish={panel.dish}
              categories={ready.categories}
              initialCategoryId={categoryId}
              futureDay={futureDay(panel.dish?.id)}
              onBusy={setBusy}
              onSaved={onSaved}
            />
          ) : null}
        </GlassPanel>
      ) : null}
    </div>
  );
}
