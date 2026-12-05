import { Button, Select, Switch, TextField } from "@cma/ui";
import { useState, type FormEvent } from "react";
import tenant from "virtual:tenant";
import type { FirmRow, PackageOption } from "./api.ts";
import {
  errorKey,
  menuHost,
  slugify,
  toTimeInput,
  validateFirm,
  type FirmErrors,
  type FirmForm as Form,
  type FirmValue,
} from "./logic.ts";
import { useText } from "./useText.ts";

const fromRow = (f: FirmRow | null): Form => ({
  name: f?.name ?? "",
  slug: f?.slug ?? "",
  packageId: f?.package_id ?? "",
  quota: String(f?.quota ?? 0),
  cutoff: toTimeInput(f?.cutoff_time),
  delivery: toTimeInput(f?.delivery_time),
  active: f?.is_active ?? true,
});

const ID = {
  name: "fm-name",
  slug: "fm-slug",
  slugLabel: "fm-slug-label",
  slugNote: "fm-slug-note",
  package: "fm-package",
  quota: "fm-quota",
  cutoff: "fm-cutoff",
  delivery: "fm-delivery",
} as const;

/**
 * Firm fields (#15): name, address, package, quota (not below the active employees), cut-off time (the
 * tenant default when empty), delivery time and active. The server enforces the same rules.
 *
 * The address (slug) is derived from the name and editable only while the firm is created. Printed QR codes
 * point to it, so afterwards it is shown read-only and never sent (#99; the server rejects a change).
 */
export function FirmForm({
  firm,
  packages,
  activeCount,
  defaultCutoff,
  save,
  onSaved,
}: {
  firm: FirmRow | null;
  packages: readonly PackageOption[];
  activeCount: number;
  defaultCutoff: string | null;
  save: (value: FirmValue) => Promise<FirmRow>;
  onSaved: (firm: FirmRow) => void;
}) {
  const { t, text, number } = useText();
  const [form, setForm] = useState<Form>(() => fromRow(firm));
  // Yeni firmada adres, adres alanına dokunulana kadar addan türer
  const [slugTouched, setSlugTouched] = useState(firm !== null);
  const [errors, setErrors] = useState<FirmErrors | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const v = validateFirm(form, { activeCount, slugLocked: firm !== null });
    if (!v.ok) {
      setErrors(v.errors);
      const first = v.errors.name
        ? ID.name
        : v.errors.slug
          ? ID.slug
          : v.errors.package
            ? ID.package
            : v.errors.quota
              ? ID.quota
              : ID.cutoff;
      document.getElementById(first)?.focus();
      return;
    }
    setErrors(null);
    setBusy(true);
    try {
      const saved = await save(v.value);
      onSaved(saved);
    } catch (err) {
      setError(t(errorKey(err), { count: activeCount }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="fm-form" noValidate onSubmit={(e) => void submit(e)}>
      <TextField
        id={ID.name}
        label={t("admin.firms.form.name")}
        autoComplete="off"
        required
        maxLength={120}
        value={form.name}
        onChange={(e) =>
          set(
            slugTouched ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value) },
          )
        }
        error={errors?.name ? t("admin.firms.form.errors.name") : undefined}
      />
      {firm ? (
        <LockedAddress label={t("admin.firms.form.slug")} note={t("admin.firms.form.slugLocked")}>
          {`${menuHost(tenant.domains)}/${firm.slug}`}
        </LockedAddress>
      ) : (
        <TextField
          id={ID.slug}
          label={t("admin.firms.form.slug")}
          hint={t("admin.firms.form.slugHint", { host: menuHost(tenant.domains), slug: form.slug || "…" })}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={61}
          value={form.slug}
          onChange={(e) => {
            setSlugTouched(true);
            set({ slug: e.target.value.toLowerCase() });
          }}
          error={errors?.slug ? t("admin.firms.form.errors.slug") : undefined}
        />
      )}
      <Select
        id={ID.package}
        label={t("admin.firms.form.package")}
        placeholder={t("admin.firms.form.packagePlaceholder")}
        required
        options={packages.map((p) => ({ value: p.id, label: text(p.name_i18n) }))}
        value={form.packageId}
        onChange={(e) => set({ packageId: e.target.value })}
        error={errors?.package ? t("admin.firms.form.errors.package") : undefined}
      />
      <TextField
        id={ID.quota}
        label={t("admin.firms.form.quota")}
        hint={t("admin.firms.form.quotaHint", { count: activeCount, active: number(activeCount) })}
        type="number"
        inputMode="numeric"
        min={activeCount}
        step={1}
        required
        value={form.quota}
        onChange={(e) => set({ quota: e.target.value })}
        error={
          errors?.quota
            ? t(`admin.firms.form.errors.quota_${errors.quota}`, { active: number(activeCount) })
            : undefined
        }
      />
      <div className="fm-form__times">
        <TextField
          id={ID.cutoff}
          label={t("admin.firms.form.cutoff")}
          hint={
            defaultCutoff
              ? t("admin.firms.form.cutoffHint", { time: toTimeInput(defaultCutoff) })
              : t("admin.firms.form.cutoffHintNoDefault")
          }
          type="time"
          value={form.cutoff}
          onChange={(e) => set({ cutoff: e.target.value })}
          error={errors?.times ? t("admin.firms.form.errors.times") : undefined}
        />
        <TextField
          id={ID.delivery}
          label={t("admin.firms.form.delivery")}
          hint={t("admin.firms.form.deliveryHint")}
          type="time"
          value={form.delivery}
          onChange={(e) => set({ delivery: e.target.value })}
        />
      </div>
      <Switch
        label={t("admin.firms.form.active")}
        description={t("admin.firms.form.activeHint")}
        checked={form.active}
        onChange={(active) => set({ active })}
      />
      {error ? (
        <p role="alert" className="fm-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" block aria-disabled={busy || undefined}>
        {busy
          ? t("admin.firms.form.saving")
          : firm
            ? t("admin.firms.form.save")
            : t("admin.firms.form.create")}
      </Button>
    </form>
  );
}

/** The saved address as plain text (not a disabled field) with the reason it cannot change. */
function LockedAddress({ label, note, children }: { label: string; note: string; children: string }) {
  return (
    <div role="group" className="cma-field" aria-labelledby={ID.slugLabel} aria-describedby={ID.slugNote}>
      <span id={ID.slugLabel} className="cma-field__label">
        {label}
      </span>
      <p className="fm-locked">
        <LockIcon />
        <span className="fm-locked__value">{children}</span>
      </p>
      <p id={ID.slugNote} className="cma-field__hint">
        {note}
      </p>
    </div>
  );
}

function LockIcon() {
  return (
    <svg
      className="fm-locked__icon"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
