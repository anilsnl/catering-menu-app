import { safeImageProps } from "@cma/supabase/images";
import { Button, DishImage } from "@cma/ui";
import { useId, useState, type FormEvent } from "react";
import tenant from "virtual:tenant";
import { deleteRow, insertSlide, saveOrder, updateTexts } from "./api.ts";
import { cleanI18n, nextSort, reorder, type I18n, type Slide } from "./form.ts";
import {
  DeleteButton,
  LangField,
  MoveButtons,
  NoticeLines,
  SLIDE_ASPECT,
  Section,
  UploadButton,
  addErrorText,
  errorKey,
  uploadLandingImage,
  type Notice,
  type Tx,
} from "./parts.tsx";

export const MAX_SLIDES = 6;

const sameText = (a: I18n, b: I18n) => JSON.stringify(cleanI18n(a)) === JSON.stringify(cleanI18n(b));

/**
 * Slider: 16:9 images (at most 6), reordered with buttons (keyboard); the selected image's title and
 * subtitle are edited in the content locale.
 */
export function SlidesSection({
  tx,
  lang,
  slides,
  onSlides,
  onChanged,
}: {
  tx: Tx;
  lang: string;
  slides: Slide[];
  onSlides: (next: Slide[]) => void;
  onChanged: () => void;
}) {
  const { t, text } = tx;
  const ids = useId();
  const [selectedId, setSelectedId] = useState<string | null>(slides[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const full = slides.length >= MAX_SLIDES;
  const index = slides.findIndex((s) => s.id === selectedId);
  const selected = index >= 0 ? slides[index]! : (slides[0] ?? null);
  const selectedIndex = selected ? slides.indexOf(selected) : -1;

  const label = (s: Slide, i: number) => {
    const title = text(s.title_i18n);
    return title
      ? t("admin.landing.slides.itemTitled", { n: i + 1, title })
      : t("admin.landing.slides.item", { n: i + 1 });
  };

  async function add(file: File) {
    if (full) return;
    setBusy(true);
    setNotice({ kind: "status", text: t("admin.landing.uploading") });
    try {
      const key = await uploadLandingImage(file, SLIDE_ASPECT);
      const slide = await insertSlide(key, nextSort(slides));
      onSlides([...slides, slide]);
      setSelectedId(slide.id);
      setNotice({ kind: "status", text: t("admin.landing.slides.added") });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: addErrorText(tx, err) });
    } finally {
      setBusy(false);
    }
  }

  async function move(delta: -1 | 1) {
    if (!selected) return;
    const r = reorder(slides, selectedIndex, delta);
    if (!r) return;
    setBusy(true);
    try {
      await saveOrder("landing_slides", r.changes);
      onSlides(r.items);
      setNotice({
        kind: "status",
        text: t("admin.landing.move.moved", {
          name: label(selected, selectedIndex),
          position: selectedIndex + delta + 1,
        }),
      });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err, "order")) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Slide, i: number) {
    setBusy(true);
    try {
      await deleteRow("landing_slides", s.id);
      const next = slides.filter((x) => x.id !== s.id);
      onSlides(next);
      setSelectedId(next[Math.min(i, next.length - 1)]?.id ?? null);
      setNotice({ kind: "status", text: t("admin.landing.remove.done", { name: label(s, i) }) });
      onChanged();
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err, "delete")) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title={t("admin.landing.slides.title")}
      aside={t("admin.landing.slides.hint", { max: MAX_SLIDES })}
    >
      {slides.length ? (
        <ul className="lp-strip" aria-label={t("admin.landing.slides.listLabel")}>
          {slides.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className="lp-thumb"
                aria-pressed={s.id === selected?.id}
                onClick={() => {
                  setSelectedId(s.id);
                  setNotice(null);
                }}
              >
                <DishImage
                  size="fill"
                  alt=""
                  {...safeImageProps(tenant.supabase.url, "landing", s.image_path)}
                />
                <span className="lp-thumb__n" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="visually-hidden">{label(s, i)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="secondary">{t("admin.landing.slides.empty")}</p>
      )}
      <div className="lp-row">
        <UploadButton
          label={t("admin.landing.slides.add")}
          busy={busy}
          disabled={full}
          describedBy={`${ids}-hint`}
          onFile={add}
        />
        <p id={`${ids}-hint`} className="lp-hint">
          {full ? t("admin.landing.slides.full", { max: MAX_SLIDES }) : t("admin.landing.slides.addHint")}
        </p>
      </div>
      <NoticeLines notice={notice} />
      {selected ? (
        <SlideEditor
          key={selected.id}
          tx={tx}
          lang={lang}
          slide={selected}
          index={selectedIndex}
          count={slides.length}
          busy={busy}
          name={label(selected, selectedIndex)}
          onSaved={(s) => {
            onSlides(slides.map((x) => (x.id === s.id ? s : x)));
            onChanged();
          }}
          onMove={(d) => void move(d)}
          onDelete={() => remove(selected, selectedIndex)}
        />
      ) : null}
    </Section>
  );
}

function SlideEditor({
  tx,
  lang,
  slide,
  index,
  count,
  busy,
  name,
  onSaved,
  onMove,
  onDelete,
}: {
  tx: Tx;
  lang: string;
  slide: Slide;
  index: number;
  count: number;
  busy: boolean;
  name: string;
  onSaved: (s: Slide) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => Promise<void>;
}) {
  const { t } = tx;
  const [title, setTitle] = useState<I18n>(slide.title_i18n);
  const [subtitle, setSubtitle] = useState<I18n>(slide.subtitle_i18n);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (sameText(title, slide.title_i18n) && sameText(subtitle, slide.subtitle_i18n)) {
      setNotice({ kind: "status", text: t("admin.landing.noChanges") });
      return;
    }
    setSaving(true);
    setNotice(null);
    const values = { title_i18n: cleanI18n(title), subtitle_i18n: cleanI18n(subtitle) };
    try {
      await updateTexts("landing_slides", slide.id, values);
      onSaved({ ...slide, ...values });
      setNotice({ kind: "status", text: t("admin.landing.saved") });
    } catch (err) {
      setNotice({ kind: "alert", text: t(errorKey(err)) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="lp-editor" noValidate onSubmit={(e) => void submit(e)} aria-label={name}>
      <h3 className="lp-editor__title">{name}</h3>
      <div className="lp-pair">
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.slides.heading")}
          value={title}
          onChange={setTitle}
        />
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.slides.subheading")}
          value={subtitle}
          onChange={setSubtitle}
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
