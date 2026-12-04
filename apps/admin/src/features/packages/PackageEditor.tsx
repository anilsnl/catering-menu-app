import { Avatar, Button, SegmentedControl, Stepper, TextField } from "@cma/ui";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import tenant from "virtual:tenant";
import { deletePackage, savePackage, saveRules, type Category, type PackageItem } from "./api.ts";
import { CoverField } from "./CoverField.tsx";
import {
  MAX_OPTIONS,
  MIN_OPTIONS,
  emptyForm,
  errorKey,
  formFromPackage,
  packageValues,
  validateForm,
  type FormErrors,
  type PackageForm,
} from "./form.ts";
import { useText } from "../../shared/useText.ts";

const LOCALES = tenant.i18n.locales;
const DEFAULT_LOCALE = tenant.i18n.defaultLocale;
// Ekranda aynı anda tek düzenleyici olur
const NAME_ID = "pk-name";
const CANCEL_ID = "pk-delete-cancel";

/** Kaydedilen formdan listedeki paketin yeni hali (yeniden okumadan). */
function applyForm(id: string, form: PackageForm, prev: PackageItem | null): PackageItem {
  const values = packageValues(form);
  return {
    id,
    sort: prev?.sort ?? 0,
    firms: prev?.firms ?? [],
    name_i18n: values.name_i18n,
    description_i18n: values.description_i18n,
    cover_path: values.cover_path,
    package_rules: Object.entries(form.rules)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ category_id: Number(id), option_count: n, pick_count: 1 })),
  };
}

type Notice = { kind: "status" | "alert"; text: string } | null;

/**
 * Paket ayarları: ad/açıklama (dil sekmeleri), kapak, kategori kuralları, firmalar, silme.
 * Masaüstünde sağdaki panelde, telefonda alt sayfada aynı bileşen.
 */
export function PackageEditor({
  pkg,
  categories,
  onSaved,
  onDeleted,
}: {
  pkg: PackageItem | null;
  categories: Category[];
  onSaved: (pkg: PackageItem) => void;
  onDeleted: (pkg: PackageItem) => void;
}) {
  const { t, text, lang, languageName, nativeName } = useText();
  const [form, setForm] = useState<PackageForm>(() =>
    pkg ? formFromPackage(pkg, LOCALES, categories) : emptyForm(LOCALES, categories),
  );
  const [contentLang, setContentLang] = useState<string>(DEFAULT_LOCALE);
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [confirming, setConfirming] = useState(false);

  const update = (next: Partial<PackageForm>) => {
    setForm((f) => ({ ...f, ...next }));
    setNotice(null);
  };
  const displayName = text(packageValues(form).name_i18n) || text(pkg?.name_i18n);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validateForm(form, DEFAULT_LOCALE);
    setErrors(found);
    if (found.name) {
      setContentLang(DEFAULT_LOCALE);
      // Sekme değişince alan yeniden çizilir; odak bir sonraki karede
      requestAnimationFrame(() => document.getElementById(NAME_ID)?.focus());
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const id = await savePackage(pkg?.id ?? null, form);
      // Paket eklendiyse kurallar başarısız olsa bile ekran onu bilir: tekrar deneme güncelleme olur
      if (!pkg) onSaved(applyForm(id, { ...form, rules: {} }, null));
      await saveRules(id, form);
      onSaved(applyForm(id, form, pkg));
      setNotice({ kind: "status", text: t("admin.packages.saved") });
    } catch (err) {
      setNotice({ kind: "alert", text: t(`admin.packages.errors.${errorKey(err)}`) });
    } finally {
      setBusy(false);
    }
  }

  function askDelete() {
    if (!pkg) return;
    if (pkg.firms.length > 0) {
      setNotice({ kind: "alert", text: t("admin.packages.errors.inUse") });
      return;
    }
    setNotice(null);
    setConfirming(true);
    requestAnimationFrame(() => document.getElementById(CANCEL_ID)?.focus());
  }

  async function confirmDelete() {
    if (!pkg) return;
    setBusy(true);
    try {
      await deletePackage(pkg.id);
      onDeleted(pkg);
    } catch (err) {
      setConfirming(false);
      setNotice({ kind: "alert", text: t(`admin.packages.errors.${errorKey(err)}`) });
      setBusy(false);
    }
  }

  const isDefault = contentLang === DEFAULT_LOCALE;
  const firms = [...(pkg?.firms ?? [])].sort((a, b) => a.name.localeCompare(b.name, lang));

  return (
    <form className="pk-editor" noValidate onSubmit={(e) => void submit(e)}>
      {LOCALES.length > 1 ? (
        <SegmentedControl
          label={t("admin.packages.contentLanguage")}
          showLabel
          value={contentLang}
          onChange={setContentLang}
          options={LOCALES.map((l) => ({ value: l, label: nativeName(l), lang: l }))}
        />
      ) : null}
      <TextField
        key={`name-${contentLang}`}
        id={NAME_ID}
        label={t("admin.packages.name")}
        lang={contentLang}
        value={form.name[contentLang] ?? ""}
        onChange={(e) => update({ name: { ...form.name, [contentLang]: e.target.value } })}
        hint={isDefault ? t("admin.packages.nameRequiredHint") : t("admin.packages.nameOptionalHint")}
        error={
          errors.name && isDefault
            ? t("admin.packages.errors.nameRequired", { language: languageName(DEFAULT_LOCALE) })
            : undefined
        }
        required={isDefault}
        autoComplete="off"
        maxLength={60}
      />
      <TextField
        key={`desc-${contentLang}`}
        label={t("admin.packages.description")}
        lang={contentLang}
        value={form.description[contentLang] ?? ""}
        onChange={(e) => update({ description: { ...form.description, [contentLang]: e.target.value } })}
        autoComplete="off"
        maxLength={200}
      />

      <CoverField
        value={form.coverPath}
        packageName={displayName}
        onChange={(coverPath) => update({ coverPath })}
      />

      <section className="pk-section" aria-labelledby="pk-rules-title">
        <h3 id="pk-rules-title" className="pk-section__title">
          {t("admin.packages.rulesTitle")}
        </h3>
        <p className="pk-hint">{t("admin.packages.rulesHint")}</p>
        <ul className="pk-rules">
          {categories.map((c) => {
            const name = text(c.name_i18n);
            const n = form.rules[c.id] ?? 0;
            return (
              <li key={c.id} className="pk-rule">
                <Stepper
                  className="pk-rule__stepper"
                  label={name}
                  value={n}
                  min={MIN_OPTIONS}
                  max={MAX_OPTIONS}
                  onChange={(v) => update({ rules: { ...form.rules, [c.id]: v } })}
                  decrementLabel={t("admin.packages.decrease", { category: name })}
                  incrementLabel={t("admin.packages.increase", { category: name })}
                  format={(v) =>
                    v === 0 ? t("admin.packages.none") : t("admin.packages.optionCount", { count: v })
                  }
                />
                <span className="pk-rule__note">
                  {n > 0 ? t("admin.packages.pickOne") : t("admin.packages.notOffered")}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {pkg ? (
        <section className="pk-section" aria-labelledby="pk-firms-title">
          <h3 id="pk-firms-title" className="pk-section__title">
            {t("admin.packages.firmsTitle")}
          </h3>
          {firms.length ? (
            <ul className="pk-firms" aria-labelledby="pk-firms-title">
              {firms.map((f) => (
                <li key={f.id} className="pk-firm">
                  <Avatar name={f.name} locale={lang} size="sm" />
                  {f.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="pk-hint">{t("admin.packages.noFirms")}</p>
          )}
          {firms.length ? (
            <Link to="/firmalar" className="pk-link">
              {t("admin.packages.moveFirms")}
            </Link>
          ) : null}
        </section>
      ) : null}

      {pkg ? (
        <Link
          to={`/haftalik-menu?paket=${encodeURIComponent(pkg.id)}`}
          className="cma-btn cma-btn--secondary cma-btn--lg cma-btn--block"
        >
          {t("admin.packages.openWeek")}
        </Link>
      ) : null}

      <div className="pk-messages">
        <p role="status" className="pk-success">
          {notice?.kind === "status" ? notice.text : busy ? t("admin.packages.saving") : ""}
        </p>
        {notice?.kind === "alert" ? (
          <p role="alert" className="pk-error">
            {notice.text}
          </p>
        ) : null}
      </div>

      {confirming && pkg ? (
        <div className="pk-confirm" role="group" aria-labelledby="pk-confirm-text">
          <p id="pk-confirm-text">{t("admin.packages.deleteConfirm", { name: displayName })}</p>
          <div className="pk-actions">
            <Button id={CANCEL_ID} onClick={() => setConfirming(false)} disabled={busy}>
              {t("admin.packages.deleteNo")}
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()} disabled={busy}>
              {t("admin.packages.deleteYes")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="pk-actions">
          {pkg ? (
            <Button variant="destructive" onClick={askDelete} disabled={busy}>
              {t("admin.packages.delete")}
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={busy}>
            {t("admin.packages.save")}
          </Button>
        </div>
      )}
    </form>
  );
}
