import { imageSrcSet, imageUrl, type ImageBucket } from "@cma/supabase/images";
import { Button, DishImage, GlassPanel, SearchField, useNarrow } from "@cma/ui";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import tenant from "virtual:tenant";
import { deleteRow, insertFeatured, loadDishes, saveOrder, updateTexts, type LibraryDish } from "./api.ts";
import { cleanI18n, featuredTitleMissing, nextSort, reorder, type Featured, type I18n } from "./form.ts";
import {
  DeleteButton,
  FEATURED_ASPECT,
  LangField,
  MoveButtons,
  NoticeLines,
  Section,
  UploadButton,
  addErrorText,
  errorKey,
  uploadLandingImage,
  type Notice,
  type Tx,
} from "./parts.tsx";

export const MAX_FEATURED = 8;
const DEFAULT_LOCALE = tenant.i18n.defaultLocale;
const TITLE_ID = "lp-featured-title";

/** Card image: a custom image lives in the `landing` bucket, a library dish in `dishes`. */
function imageOf(f: Featured): { bucket: ImageBucket; key: string } | null {
  if (f.image_path) return { bucket: "landing", key: f.image_path };
  if (f.dish?.image_path) return { bucket: "dishes", key: f.dish.image_path };
  return null;
}

/**
 * Featured dishes: picked from the library (name and image come from the dish) or a custom image with
 * a title. Reordering uses buttons; the selected card's title/subtitle are edited in the content locale.
 */
export function FeaturedSection({
  tx,
  lang,
  onLang,
  featured,
  onFeatured,
  onChanged,
}: {
  tx: Tx;
  lang: string;
  onLang: (lang: string) => void;
  featured: Featured[];
  onFeatured: (next: Featured[]) => void;
  onChanged: () => void;
}) {
  const { t, text } = tx;
  const ids = useId();
  const [selectedId, setSelectedId] = useState<string | null>(featured[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [picking, setPicking] = useState(false);
  // After a custom image is added, focus the new card's title field (once the editor has rendered)
  const [focusTitleOf, setFocusTitleOf] = useState<string | null>(null);
  const full = featured.length >= MAX_FEATURED;
  const found = featured.findIndex((f) => f.id === selectedId);
  const selectedIndex = found >= 0 ? found : featured.length ? 0 : -1;
  const selected = selectedIndex >= 0 ? featured[selectedIndex]! : null;

  const nameOf = (f: Featured) =>
    text(f.title_i18n) || text(f.dish?.name_i18n) || t("admin.landing.featured.untitled");

  async function addDish(dish: LibraryDish) {
    if (full) return;
    setBusy(true);
    try {
      const row = await insertFeatured({ dish_id: dish.id }, nextSort(featured));
      onFeatured([...featured, row]);
      setSelectedId(row.id);
      setNotice({ kind: "status", text: t("admin.landing.featured.added", { name: text(dish.name_i18n) }) });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err)) });
    } finally {
      setBusy(false);
    }
  }

  async function addCustom(file: File) {
    if (full) return;
    setBusy(true);
    setNotice({ kind: "status", text: t("admin.landing.uploading") });
    try {
      const key = await uploadLandingImage(file, FEATURED_ASPECT);
      const row = await insertFeatured({ image_path: key }, nextSort(featured));
      onFeatured([...featured, row]);
      setSelectedId(row.id);
      setNotice({ kind: "status", text: t("admin.landing.featured.customAdded") });
      onChanged();
      // A custom image has no title yet: move to the title field in the default locale
      if (lang !== DEFAULT_LOCALE) onLang(DEFAULT_LOCALE);
      setFocusTitleOf(row.id);
    } catch (err) {
      setNotice({ kind: "alert", text: addErrorText(tx, err) });
    } finally {
      setBusy(false);
    }
  }

  async function move(delta: -1 | 1) {
    if (!selected) return;
    const r = reorder(featured, selectedIndex, delta);
    if (!r) return;
    setBusy(true);
    try {
      await saveOrder("landing_featured", r.changes);
      onFeatured(r.items);
      setNotice({
        kind: "status",
        text: t("admin.landing.move.moved", { name: nameOf(selected), position: selectedIndex + delta + 1 }),
      });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err, "order")) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(f: Featured, i: number) {
    setBusy(true);
    try {
      await deleteRow("landing_featured", f.id);
      const next = featured.filter((x) => x.id !== f.id);
      onFeatured(next);
      setSelectedId(next[Math.min(i, next.length - 1)]?.id ?? null);
      setNotice({ kind: "status", text: t("admin.landing.remove.done", { name: nameOf(f) }) });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err, "delete")) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title={t("admin.landing.featured.title")}
      aside={t("admin.landing.featured.hint", { max: MAX_FEATURED })}
      actions={
        <>
          <Button
            aria-disabled={full || busy || undefined}
            aria-describedby={full ? `${ids}-full` : undefined}
            onClick={() => !full && !busy && setPicking(true)}
          >
            {t("admin.landing.featured.fromLibrary")}
          </Button>
          <UploadButton
            label={t("admin.landing.featured.custom")}
            busy={busy}
            disabled={full}
            describedBy={full ? `${ids}-full` : undefined}
            onFile={addCustom}
          />
        </>
      }
    >
      {full ? (
        <p id={`${ids}-full`} className="lp-hint">
          {t("admin.landing.featured.full", { max: MAX_FEATURED })}
        </p>
      ) : null}
      {featured.length ? (
        <ul className="lp-grid" aria-label={t("admin.landing.featured.listLabel")}>
          {featured.map((f, i) => {
            const img = imageOf(f);
            const missing = featuredTitleMissing(f, DEFAULT_LOCALE);
            const inactive = f.dish !== null && !f.dish.is_active;
            return (
              <li key={f.id}>
                <button
                  type="button"
                  className="lp-dish"
                  aria-pressed={f.id === selected?.id}
                  onClick={() => {
                    setSelectedId(f.id);
                    setFocusTitleOf(null);
                    setNotice(null);
                  }}
                >
                  <DishImage
                    size="fill"
                    className="lp-dish__img"
                    alt=""
                    {...(img
                      ? {
                          src: imageUrl(tenant.supabase.url, img.bucket, img.key, 400),
                          srcSet: imageSrcSet(tenant.supabase.url, img.bucket, img.key),
                          sizes: "200px",
                        }
                      : {})}
                  />
                  <span className="lp-dish__body">
                    <span className="lp-dish__name">
                      <span className="visually-hidden">{`${i + 1}. `}</span>
                      {nameOf(f)}
                    </span>
                    <span className="lp-dish__src">
                      {t(
                        f.dish_id
                          ? "admin.landing.featured.sourceLibrary"
                          : "admin.landing.featured.sourceCustom",
                      )}
                    </span>
                    {missing ? (
                      <span className="lp-badge lp-badge--warn">
                        {t("admin.landing.featured.titleMissing")}
                      </span>
                    ) : null}
                    {inactive ? (
                      <span className="lp-badge lp-badge--warn">{t("admin.landing.featured.inactive")}</span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="secondary">{t("admin.landing.featured.empty")}</p>
      )}
      <NoticeLines notice={notice} />
      {selected ? (
        <FeaturedEditor
          key={selected.id}
          tx={tx}
          lang={lang}
          onLang={onLang}
          item={selected}
          focusTitle={focusTitleOf === selected.id}
          name={nameOf(selected)}
          index={selectedIndex}
          count={featured.length}
          busy={busy}
          onSaved={(f) => {
            onFeatured(featured.map((x) => (x.id === f.id ? f : x)));
            onChanged();
          }}
          onMove={(d) => void move(d)}
          onDelete={() => remove(selected, selectedIndex)}
        />
      ) : null}
      <DishPicker
        tx={tx}
        open={picking}
        taken={new Set(featured.flatMap((f) => (f.dish_id ? [f.dish_id] : [])))}
        onClose={() => setPicking(false)}
        onPick={(d) => {
          setPicking(false);
          void addDish(d);
        }}
      />
    </Section>
  );
}

function FeaturedEditor({
  tx,
  lang,
  onLang,
  item,
  focusTitle,
  name,
  index,
  count,
  busy,
  onSaved,
  onMove,
  onDelete,
}: {
  tx: Tx;
  lang: string;
  onLang: (lang: string) => void;
  item: Featured;
  focusTitle: boolean;
  name: string;
  index: number;
  count: number;
  busy: boolean;
  onSaved: (f: Featured) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => Promise<void>;
}) {
  const { t, text, languageName } = tx;
  const [title, setTitle] = useState<I18n>(item.title_i18n);
  const [subtitle, setSubtitle] = useState<I18n>(item.subtitle_i18n);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [titleError, setTitleError] = useState(false);
  // Focus request for the title field: switching locale re-renders the field, so focus after render
  const [focusTick, setFocusTick] = useState(focusTitle ? 1 : 0);
  useEffect(() => {
    if (focusTick) document.getElementById(TITLE_ID)?.focus();
  }, [focusTick]);
  const custom = item.dish_id === null;
  const dishName = text(item.dish?.name_i18n);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (featuredTitleMissing({ dish_id: item.dish_id, title_i18n: title }, DEFAULT_LOCALE)) {
      setTitleError(true);
      setNotice(null);
      if (lang !== DEFAULT_LOCALE) onLang(DEFAULT_LOCALE);
      setFocusTick((n) => n + 1);
      return;
    }
    setTitleError(false);
    const values = { title_i18n: cleanI18n(title), subtitle_i18n: cleanI18n(subtitle) };
    if (
      JSON.stringify(values) ===
      JSON.stringify({ title_i18n: cleanI18n(item.title_i18n), subtitle_i18n: cleanI18n(item.subtitle_i18n) })
    ) {
      setNotice({ kind: "status", text: t("admin.landing.noChanges") });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await updateTexts("landing_featured", item.id, values);
      onSaved({ ...item, ...values });
      setNotice({ kind: "status", text: t("admin.landing.saved") });
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err)) });
    } finally {
      setSaving(false);
    }
  }

  const isDefault = lang === DEFAULT_LOCALE;
  return (
    <form className="lp-editor" noValidate onSubmit={(e) => void submit(e)} aria-label={name}>
      <h3 className="lp-editor__title">{name}</h3>
      <div className="lp-pair">
        <LangField
          tx={tx}
          id={TITLE_ID}
          lang={lang}
          label={t("admin.landing.featured.titleLabel")}
          value={title}
          onChange={setTitle}
          placeholder={custom ? undefined : dishName}
          hint={
            custom
              ? isDefault
                ? t("admin.landing.featured.titleRequired", { language: languageName(DEFAULT_LOCALE) })
                : t("admin.landing.optionalLang")
              : t("admin.landing.featured.titleFromDish", { name: dishName })
          }
          error={
            titleError && isDefault
              ? t("admin.landing.errors.titleRequired", { language: languageName(DEFAULT_LOCALE) })
              : undefined
          }
        />
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.featured.subtitle")}
          value={subtitle}
          onChange={setSubtitle}
          hint={t("admin.landing.featured.subtitleHint")}
        />
      </div>
      <div className="lp-actions">
        <Button type="submit" variant="primary" aria-disabled={saving || undefined}>
          {t(saving ? "admin.landing.saving" : "admin.landing.save")}
        </Button>
        <MoveButtons tx={tx} index={index} count={count} busy={busy} onMove={onMove} />
        <DeleteButton tx={tx} name={name} busy={busy} onConfirm={onDelete} />
      </div>
      <NoticeLines notice={notice} />
    </form>
  );
}

type Dishes = { status: "loading" } | { status: "error" } | { status: "ready"; dishes: LibraryDish[] };

/** "Pick from library": active dishes with search. Dishes already featured are marked and disabled. */
function DishPicker({
  tx,
  open,
  taken,
  onClose,
  onPick,
}: {
  tx: Tx;
  open: boolean;
  taken: Set<string>;
  onClose: () => void;
  onPick: (dish: LibraryDish) => void;
}) {
  const narrow = useNarrow();
  return (
    <GlassPanel
      open={open}
      onClose={onClose}
      title={tx.t("admin.landing.featured.pickerTitle")}
      closeLabel={tx.t("common.close")}
      variant={narrow ? "sheet" : "side"}
    >
      {/* Dishes are re-read on every open (the library may have changed in the meantime) */}
      {open ? <PickerBody tx={tx} taken={taken} onPick={onPick} /> : null}
    </GlassPanel>
  );
}

function PickerBody({
  tx,
  taken,
  onPick,
}: {
  tx: Tx;
  taken: Set<string>;
  onPick: (dish: LibraryDish) => void;
}) {
  const { t, text, lang } = tx;
  const [dishes, setDishes] = useState<Dishes>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadDishes()
      .then((d) => !cancelled && setDishes({ status: "ready", dishes: d }))
      .catch(() => !cancelled && setDishes({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const list = useMemo(() => {
    if (dishes.status !== "ready") return [];
    const q = query.trim().toLocaleLowerCase(lang);
    return dishes.dishes
      .map((d) => ({ d, name: text(d.name_i18n) }))
      .filter((x) => !q || x.name.toLocaleLowerCase(lang).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [dishes, query, lang, text]);

  return (
    <div className="lp-picker">
      <SearchField
        label={t("admin.landing.featured.search")}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      {dishes.status === "loading" ? (
        <p role="status" className="secondary">
          {t("common.loading")}
        </p>
      ) : dishes.status === "error" ? (
        <div className="lp-row">
          <p role="alert" className="lp-error">
            {t("admin.landing.featured.dishesError")}
          </p>
          <Button
            onClick={() => {
              setDishes({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <>
          <p role="status" className="lp-hint">
            {t("admin.landing.featured.results", { count: list.length })}
          </p>
          <ul className="lp-picker__list" aria-label={t("admin.landing.featured.pickerTitle")}>
            {list.map(({ d, name }) => {
              const already = taken.has(d.id);
              return (
                <li key={d.id} className="lp-picker__row">
                  <DishImage
                    size="sm"
                    alt=""
                    src={d.image_path ? imageUrl(tenant.supabase.url, "dishes", d.image_path, 400) : null}
                  />
                  <span className="lp-picker__name">{name}</span>
                  <Button
                    variant={already ? "plain" : "secondary"}
                    aria-disabled={already || undefined}
                    onClick={() => !already && onPick(d)}
                  >
                    {already ? t("admin.landing.featured.alreadyAdded") : t("admin.landing.featured.add")}
                    <span className="visually-hidden"> {name}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
