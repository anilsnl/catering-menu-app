import { SegmentedControl, Switch, TextField } from "@cma/ui";
import { useEffect, useId, useRef, useState } from "react";
import tenant from "virtual:tenant";
import { ImageError, describeImageError, prepareImage, uploadImage } from "../../shared/images/index.ts";
import { useText } from "../../shared/useText.ts";
import { deactivateDish, dishFutureUsage, saveDish } from "./api.ts";
import { DeactivateDialog, type Choice } from "./DeactivateDialog.tsx";
import {
  ALLERGENS,
  TAGS,
  cleanI18n,
  deactivationMessage,
  validateDish,
  type Category,
  type DishErrors,
  type DishRow,
  type I18nValue,
} from "./logic.ts";
import { DISH_ASPECT, PhotoField, type PhotoValue } from "./PhotoField.tsx";

const LOCALES = tenant.i18n.locales;
const DEFAULT_LOCALE = tenant.i18n.defaultLocale;

export type Busy = null | "check" | "upload" | "save";

/**
 * Add/edit form. The submit button lives in the panel footer and is bound with `form={formId}`.
 *
 * Deactivation (#80): saving an active dish as inactive first reads `dish_future_usage`. Without upcoming
 * usage the dish is saved directly; otherwise a choice dialog opens, and the chosen option saves the other
 * fields and then calls `deactivate_dish(dish, remove)`. Closing the dialog saves nothing and returns focus
 * to "Save".
 */
export function DishForm({
  formId,
  dish,
  categories,
  initialCategoryId,
  futureDay,
  onBusy,
  onSaved,
}: {
  formId: string;
  dish: DishRow | null;
  categories: Category[];
  initialCategoryId: number | null;
  /** Yemeğin bugün ya da sonrasında yer aldığı menü günü (pasife alma uyarısı için) */
  futureDay: string | null;
  onBusy: (busy: Busy) => void;
  /** `message`: what the page announces; defaults to the "saved" message. */
  onSaved: (dish: DishRow, isNew: boolean, message?: string) => void;
}) {
  const { t, text, languageName, nativeName } = useText();
  const [locale, setLocale] = useState<string>(DEFAULT_LOCALE);
  const [name, setName] = useState<I18nValue>(dish?.name_i18n ?? {});
  const [description, setDescription] = useState<I18nValue>(dish?.description_i18n ?? {});
  const [categoryId, setCategoryId] = useState<number | null>(dish?.category_id ?? initialCategoryId);
  const [tags, setTags] = useState<string[]>(dish?.tags ?? []);
  const [allergens, setAllergens] = useState<string[]>(dish?.allergens ?? []);
  const [isActive, setIsActive] = useState(dish?.is_active ?? true);
  const [photo, setPhoto] = useState<PhotoValue>({ kind: "keep" });
  const [errors, setErrors] = useState<DishErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  // Whether the dialog is still on screen; if Escape closed it mid-request, errors go to the form instead.
  const choiceOpen = useRef(false);
  // Doğrulamadan sonra odaklanacak alan; render sonrası uygulanır (dil sekmesi değişmiş olabilir)
  const focus = useRef<"name" | "category" | null>(null);
  const nameId = useId();
  const descId = useId();
  const categoryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focus.current === "name") document.getElementById(nameId)?.focus();
    if (focus.current === "category") categoryRef.current?.querySelector("input")?.focus();
    focus.current = null;
  });

  const multi = LOCALES.length > 1;
  const defaultName = languageName(DEFAULT_LOCALE);
  const isDefault = locale === DEFAULT_LOCALE;
  const toggle = (list: string[], key: string, on: boolean) =>
    on ? [...new Set([...list, key])] : list.filter((k) => k !== key);

  async function submit() {
    const found = validateDish({ name, categoryId }, DEFAULT_LOCALE);
    setErrors(found);
    setFailure(null);
    if (found.name) {
      setLocale(DEFAULT_LOCALE);
      focus.current = "name";
      return;
    }
    if (found.category || categoryId === null) {
      focus.current = "category";
      return;
    }
    if (dish && dish.is_active && !isActive) {
      onBusy("check");
      try {
        const rows = await dishFutureUsage(dish.id);
        if (rows.length) {
          choiceOpen.current = true;
          setChoice({ rows, busy: null, error: "" });
          return;
        }
      } catch {
        setFailure(t("admin.dishes.deactivate.checkError"));
        return;
      } finally {
        onBusy(null);
      }
    }
    await persist(null);
  }

  /** Saves the fields. A non-null `remove` deactivates the dish through `deactivate_dish` (#80). */
  async function persist(remove: boolean | null) {
    let stage: Busy = null;
    const fail = (message: string) =>
      remove !== null && choiceOpen.current
        ? setChoice((c) => c && { ...c, busy: null, error: message })
        : setFailure(message);
    if (remove !== null) setChoice((c) => c && { ...c, busy: remove ? "remove" : "keep", error: "" });
    try {
      let imagePath = dish?.image_path ?? null;
      if (photo.kind === "remove") imagePath = null;
      if (photo.kind === "new") {
        stage = "upload";
        onBusy(stage);
        const img = await prepareImage(photo.source, {
          bucket: "dishes",
          aspect: DISH_ASPECT,
          crop: photo.crop,
        });
        imagePath = await uploadImage(img);
      }
      stage = "save";
      onBusy(stage);
      const fields = {
        category_id: categoryId as number,
        name_i18n: cleanI18n(name),
        description_i18n: cleanI18n(description),
        // Sabit sıra: veritabanında ve kartta aynı
        tags: TAGS.filter((k) => tags.includes(k)),
        allergens: ALLERGENS.filter((k) => allergens.includes(k)),
        image_path: imagePath,
      };
      if (remove === null || !dish) {
        const saved = await saveDish(dish?.id ?? null, { ...fields, is_active: isActive });
        onSaved(saved, dish === null);
        return;
      }
      // Fields first (without `is_active`), then deactivation and its menu clean-up in one transaction.
      const saved = await saveDish(dish.id, fields);
      const result = await deactivateDish(dish.id, remove);
      choiceOpen.current = false;
      setChoice(null);
      onSaved(
        { ...saved, is_active: false },
        false,
        deactivationMessage((key, o) => t(key, o ?? {}), text(saved.name_i18n), remove, result),
      );
    } catch (e) {
      if (e instanceof ImageError || stage === "upload") {
        const { key, params } = describeImageError(e);
        fail(t(key, params));
      } else if ((e as { code?: string }).code === "42501") fail(t("admin.dishes.form.forbidden"));
      else if ((e as { hint?: string }).hint === "not_found") fail(t("admin.dishes.deactivate.notFound"));
      else fail(t(remove === null ? "admin.dishes.form.saveError" : "admin.dishes.deactivate.error"));
    } finally {
      onBusy(null);
    }
  }

  /** The dialog was dismissed without a choice: nothing is saved and focus returns to "Save". */
  function closeChoice() {
    choiceOpen.current = false;
    setChoice(null);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>(`button[type="submit"][form="${CSS.escape(formId)}"]`)
        ?.focus(),
    );
  }

  return (
    <>
      <form
        id={formId}
        className="dishes-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <PhotoField existingKey={dish?.image_path ?? null} value={photo} onChange={setPhoto} />

        {multi ? (
          <SegmentedControl
            label={t("admin.dishes.form.language")}
            showLabel
            layout="fill"
            value={locale}
            onChange={setLocale}
            options={LOCALES.map((l) => ({ value: l, label: nativeName(l), lang: l }))}
          />
        ) : null}

        <TextField
          id={nameId}
          key={`name-${locale}`}
          label={
            multi ? t("admin.dishes.form.nameIn", { lang: nativeName(locale) }) : t("admin.dishes.form.name")
          }
          lang={locale}
          required={isDefault}
          autoComplete="off"
          value={name[locale] ?? ""}
          onChange={(e) => setName({ ...name, [locale]: e.currentTarget.value })}
          placeholder={isDefault ? undefined : (name[DEFAULT_LOCALE] ?? undefined)}
          hint={isDefault ? undefined : t("admin.dishes.form.optionalLocale", { lang: defaultName })}
          error={
            errors.name && isDefault ? t("admin.dishes.form.nameRequired", { lang: defaultName }) : undefined
          }
        />

        <div className="dishes-category" ref={categoryRef}>
          <SegmentedControl
            label={t("admin.dishes.form.category")}
            showLabel
            layout="fill"
            value={categoryId === null ? "" : String(categoryId)}
            onChange={(v) => {
              setCategoryId(Number(v));
              setErrors({ ...errors, category: undefined });
            }}
            options={categories.map((c) => ({ value: String(c.id), label: text(c.name_i18n) }))}
          />
          {errors.category ? (
            <p role="alert" className="cma-field__error">
              {t("admin.dishes.form.categoryRequired")}
            </p>
          ) : null}
        </div>

        <fieldset className="dishes-group">
          <legend className="cma-field__label">{t("admin.dishes.form.tags")}</legend>
          <div className="dishes-switches">
            {TAGS.map((tag) => (
              <Switch
                key={tag}
                label={t(`menu.tags.${tag}`)}
                checked={tags.includes(tag)}
                onChange={(on) => setTags(toggle(tags, tag, on))}
              />
            ))}
          </div>
        </fieldset>

        <div className="cma-field">
          <label htmlFor={descId} className="cma-field__label">
            {multi
              ? t("admin.dishes.form.descriptionIn", { lang: nativeName(locale) })
              : t("admin.dishes.form.description")}
          </label>
          <textarea
            id={descId}
            key={`desc-${locale}`}
            className="cma-input dishes-textarea"
            rows={3}
            lang={locale}
            value={description[locale] ?? ""}
            placeholder={isDefault ? undefined : (description[DEFAULT_LOCALE] ?? undefined)}
            onChange={(e) => setDescription({ ...description, [locale]: e.currentTarget.value })}
          />
        </div>

        <fieldset className="dishes-group">
          <legend className="cma-field__label">{t("admin.dishes.form.allergens")}</legend>
          <div className="dishes-allergens">
            {ALLERGENS.map((a) => (
              <label key={a} className="dishes-check">
                <input
                  type="checkbox"
                  checked={allergens.includes(a)}
                  onChange={(e) => setAllergens(toggle(allergens, a, e.currentTarget.checked))}
                />
                <span>{t(`menu.allergens.${a}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {dish ? (
          <div className="dishes-switches">
            <Switch
              label={t("admin.dishes.form.active")}
              checked={isActive}
              onChange={setIsActive}
              description={
                <>
                  {t("admin.dishes.form.activeHint")}
                  {futureDay ? ` ${t("admin.dishes.form.futureMenu", { date: futureDay })}` : null}
                </>
              }
            />
          </div>
        ) : null}

        {failure ? (
          <p role="alert" className="dishes-failure">
            {failure}
          </p>
        ) : null}
      </form>
      <DeactivateDialog
        dishName={text(cleanI18n(name)) || text(dish?.name_i18n ?? {})}
        choice={choice}
        onChoose={(remove) => void persist(remove)}
        onClose={closeChoice}
      />
    </>
  );
}
