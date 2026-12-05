import { Button, Switch, TextField } from "@cma/ui";
import { useRef, useState, type FormEvent } from "react";
import tenant from "virtual:tenant";
import { saveSettings } from "./api.ts";
import {
  settingsDraft,
  validateSettings,
  type Settings,
  type SettingsDraft,
  type SettingsErrors,
} from "./form.ts";
import { LangField, NoticeLines, Section, errorKey, type Notice, type Tx } from "./parts.tsx";
import { toE164, whatsappLink } from "./phone.ts";

const LOCALES = tenant.i18n.locales;
const DEFAULT_LOCALE = tenant.i18n.defaultLocale;

/** Slogan, WhatsApp number and preset message, address, map, opening hours, client logos switch. */
export function GeneralForm({
  tx,
  lang,
  settings,
  onSaved,
}: {
  tx: Tx;
  lang: string;
  settings: Settings;
  onSaved: (s: Settings) => void;
}) {
  const { t } = tx;
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsDraft(settings, LOCALES));
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const update = (next: Partial<SettingsDraft>) => setDraft((d) => ({ ...d, ...next }));
  const err = (k: keyof SettingsErrors) => (errors[k] ? t(`admin.landing.errors.${errors[k]}`) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const r = validateSettings(settings, draft);
    setErrors(r.errors);
    if (Object.keys(r.errors).length) {
      setNotice(null);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (!Object.keys(r.patch).length) {
      setNotice({ kind: "status", text: t("admin.landing.noChanges") });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const saved = await saveSettings(r.patch);
      setDraft(settingsDraft(saved, LOCALES));
      onSaved(saved);
      setNotice({ kind: "status", text: t("admin.landing.saved") });
    } catch (error) {
      setNotice({ kind: "alert", text: t(errorKey(error)) });
    } finally {
      setBusy(false);
    }
  }

  // Preview of the WhatsApp link (same as the site's button): valid number + message in the selected locale
  const phone = toE164(draft.whatsappPhone);
  const message = draft.whatsappMessage[lang]?.trim() || draft.whatsappMessage[DEFAULT_LOCALE]?.trim() || "";
  const link = phone ? whatsappLink(phone, message) : null;

  return (
    <Section title={t("admin.landing.general.title")}>
      <form ref={form} className="lp-form" noValidate onSubmit={(e) => void submit(e)}>
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.general.slogan")}
          hint={t("admin.landing.general.sloganHint")}
          value={draft.slogan}
          onChange={(slogan) => update({ slogan })}
        />
        <TextField
          type="tel"
          inputMode="tel"
          autoComplete="off"
          label={t("admin.landing.general.whatsappPhone")}
          hint={t("admin.landing.phoneHint")}
          error={err("whatsappPhone")}
          value={draft.whatsappPhone}
          onChange={(e) => update({ whatsappPhone: e.currentTarget.value })}
        />
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.general.whatsappMessage")}
          hint={t("admin.landing.general.whatsappMessageHint")}
          value={draft.whatsappMessage}
          onChange={(whatsappMessage) => update({ whatsappMessage })}
        />
        {link ? (
          <p className="lp-hint lp-link">
            <span>{t("admin.landing.general.whatsappPreview")} </span>
            <a href={link} target="_blank" rel="noopener noreferrer">
              {link}
              <span className="visually-hidden"> {t("admin.landing.newTab")}</span>
            </a>
          </p>
        ) : null}
        <TextField
          label={t("admin.landing.general.address")}
          autoComplete="off"
          value={draft.address}
          onChange={(e) => update({ address: e.currentTarget.value })}
        />
        <TextField
          type="url"
          inputMode="url"
          autoComplete="off"
          label={t("admin.landing.general.mapUrl")}
          hint={t("admin.landing.general.mapUrlHint")}
          placeholder={t("admin.landing.general.mapUrlPlaceholder")}
          error={err("mapUrl")}
          value={draft.mapUrl}
          onChange={(e) => update({ mapUrl: e.currentTarget.value })}
        />
        <LangField
          tx={tx}
          lang={lang}
          label={t("admin.landing.general.openingHours")}
          hint={t("admin.landing.general.openingHoursHint")}
          value={draft.openingHours}
          onChange={(openingHours) => update({ openingHours })}
        />
        <Switch
          label={t("admin.landing.general.clientLogos")}
          description={t("admin.landing.general.clientLogosHint")}
          checked={draft.showClientLogos}
          onChange={(showClientLogos) => update({ showClientLogos })}
        />
        <div className="lp-actions">
          <Button type="submit" variant="primary" aria-disabled={busy || undefined}>
            {t(busy ? "admin.landing.saving" : "admin.landing.save")}
          </Button>
        </div>
        <NoticeLines notice={notice} />
      </form>
    </Section>
  );
}
