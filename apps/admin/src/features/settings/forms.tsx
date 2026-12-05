import { Button, Chip, TextField } from "@cma/ui";
import { useId, useRef, useState, type FormEvent } from "react";
import { saveSettings } from "./api.ts";
import {
  defaultsDraft,
  privacyDraft,
  validateDefaults,
  validatePrivacy,
  type Patch,
  type Settings,
} from "./form.ts";
import type { Text } from "./useText.ts";

const E = "admin.settings.errors.";

/** Sunucu hatası → mesaj. Sınırlar istemcide de denetlendiği için kalan hata genel. */
const saveError = (err: unknown) =>
  (err as { code?: string })?.code === "42501" ? `${E}forbidden` : `${E}save`;

/** Kaydet, durum ve hata satırı: iki formda aynı. */
function useSave(tx: Text, onSaved: (s: Settings) => void) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return {
    busy,
    message,
    error,
    reset: () => {
      setMessage("");
      setError("");
    },
    async run(patch: Patch) {
      setMessage("");
      setError("");
      if (!Object.keys(patch).length) {
        setMessage(tx.t("admin.settings.noChanges"));
        return;
      }
      setBusy(true);
      try {
        onSaved(await saveSettings(patch));
        setMessage(tx.t("admin.settings.saved"));
      } catch (err) {
        setError(tx.t(saveError(err)));
      } finally {
        setBusy(false);
      }
    },
  };
}

function SaveRow({ tx, save }: { tx: Text; save: ReturnType<typeof useSave> }) {
  return (
    <div className="set-save">
      <Button type="submit" variant="primary" aria-disabled={save.busy || undefined}>
        {tx.t(save.busy ? "admin.settings.saving" : "admin.settings.save")}
      </Button>
      <p role="status" className="set-status">
        {save.message}
      </p>
      <p role="alert" className="set-error">
        {save.error}
      </p>
    </div>
  );
}

/** İlk hatalı alana odak (`aria-invalid` alan ya da hatalı gün grubunun ilk düğmesi). */
function focusFirstInvalid(form: HTMLFormElement | null) {
  form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] button')?.focus();
}

/** Varsayılan servis günleri, kapanış saati, giriş güvenliği. */
export function DefaultsForm({
  tx,
  settings,
  onSaved,
}: {
  tx: Text;
  settings: Settings;
  onSaved: (s: Settings) => void;
}) {
  const { t } = tx;
  const ids = useId();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(() => defaultsDraft(settings));
  const [errors, setErrors] = useState<ReturnType<typeof validateDefaults>["errors"]>({});
  const save = useSave(tx, (s) => {
    setDraft(defaultsDraft(s));
    onSaved(s);
  });
  const err = (k: keyof typeof errors) => (errors[k] ? t(`${E}${errors[k]}`) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (save.busy) return;
    const r = validateDefaults(settings, draft);
    setErrors(r.errors);
    if (Object.keys(r.errors).length) {
      save.reset();
      requestAnimationFrame(() => focusFirstInvalid(form.current));
      return;
    }
    await save.run(r.patch);
  }

  const toggleDay = (dow: number) =>
    setDraft((d) => ({
      ...d,
      workdays: d.workdays.includes(dow) ? d.workdays.filter((x) => x !== dow) : [...d.workdays, dow],
    }));

  const workdaysError = err("workdays");
  return (
    <form ref={form} className="set-form" noValidate onSubmit={(e) => void submit(e)}>
      <h2 id={`${ids}-title`} className="set-card-title">
        {t("admin.settings.defaults.title")}
      </h2>

      <div
        role="group"
        aria-labelledby={`${ids}-wd`}
        aria-describedby={workdaysError ? `${ids}-wd-err` : `${ids}-wd-hint`}
        className="set-workdays"
        data-invalid={workdaysError ? true : undefined}
      >
        <span id={`${ids}-wd`} className="cma-field__label">
          {t("admin.settings.defaults.workdays")}
        </span>
        <div className="set-workdays__chips">
          {[1, 2, 3, 4, 5, 6, 7].map((dow) => (
            <Chip key={dow} selected={draft.workdays.includes(dow)} onClick={() => toggleDay(dow)}>
              <span aria-hidden="true">{tx.weekdayShort(dow)}</span>
              <span className="visually-hidden">{tx.weekdayLong(dow)}</span>
            </Chip>
          ))}
        </div>
        {workdaysError ? (
          <p id={`${ids}-wd-err`} className="cma-field__error">
            {workdaysError}
          </p>
        ) : (
          <p id={`${ids}-wd-hint`} className="cma-field__hint">
            {t("admin.settings.defaults.workdaysHint")}
          </p>
        )}
      </div>

      <TextField
        type="time"
        label={t("admin.settings.defaults.cutoff")}
        hint={t("admin.settings.defaults.cutoffHint")}
        error={err("cutoff")}
        value={draft.cutoff}
        required
        onChange={(e) => {
          const v = e.currentTarget.value;
          setDraft((d) => ({ ...d, cutoff: v }));
        }}
      />

      <fieldset className="set-fieldset" aria-describedby={`${ids}-sec`}>
        <legend className="set-subtitle">{t("admin.settings.defaults.security")}</legend>
        <div className="set-pair">
          <TextField
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            label={t("admin.settings.defaults.attempts")}
            hint={t("admin.settings.defaults.attemptsHint")}
            error={err("attempts")}
            value={draft.attempts}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setDraft((d) => ({ ...d, attempts: v }));
            }}
          />
          <TextField
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            label={t("admin.settings.defaults.lockMinutes")}
            hint={t("admin.settings.defaults.lockMinutesHint")}
            error={err("lockMinutes")}
            value={draft.lockMinutes}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setDraft((d) => ({ ...d, lockMinutes: v }));
            }}
          />
        </div>
        <p id={`${ids}-sec`} className="secondary set-note">
          {t("admin.settings.defaults.securitySummary", {
            attempts: settings.login_max_attempts,
            minutes: settings.login_lock_minutes,
          })}
        </p>
      </fieldset>

      <SaveRow tx={tx} save={save} />
    </form>
  );
}

/** KVKK aydınlatma metni bağlantısı ve seçim saklama süresi (ADR 0004). */
export function PrivacyForm({
  tx,
  settings,
  onSaved,
}: {
  tx: Text;
  settings: Settings;
  onSaved: (s: Settings) => void;
}) {
  const { t } = tx;
  const ids = useId();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(() => privacyDraft(settings));
  const [errors, setErrors] = useState<ReturnType<typeof validatePrivacy>["errors"]>({});
  const save = useSave(tx, (s) => {
    setDraft(privacyDraft(s));
    onSaved(s);
  });
  const err = (k: keyof typeof errors) => (errors[k] ? t(`${E}${errors[k]}`) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (save.busy) return;
    const r = validatePrivacy(settings, draft);
    setErrors(r.errors);
    if (Object.keys(r.errors).length) {
      save.reset();
      requestAnimationFrame(() => focusFirstInvalid(form.current));
      return;
    }
    await save.run(r.patch);
  }

  return (
    <form ref={form} className="set-form" noValidate onSubmit={(e) => void submit(e)}>
      <h2 id={`${ids}-title`} className="set-card-title">
        {t("admin.settings.privacy.title")}
      </h2>
      <TextField
        type="url"
        inputMode="url"
        autoComplete="url"
        placeholder={t("admin.settings.privacy.kvkkUrlPlaceholder")}
        label={t("admin.settings.privacy.kvkkUrl")}
        hint={t("admin.settings.privacy.kvkkUrlHint")}
        error={err("kvkkUrl")}
        value={draft.kvkkUrl}
        onChange={(e) => {
          const v = e.currentTarget.value;
          setDraft((d) => ({ ...d, kvkkUrl: v }));
        }}
      />
      <TextField
        type="number"
        inputMode="numeric"
        min={1}
        max={120}
        label={t("admin.settings.privacy.retention")}
        hint={t("admin.settings.privacy.retentionHint")}
        error={err("retention")}
        value={draft.retention}
        onChange={(e) => {
          const v = e.currentTarget.value;
          setDraft((d) => ({ ...d, retention: v }));
        }}
      />
      <SaveRow tx={tx} save={save} />
    </form>
  );
}
