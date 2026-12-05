import { Avatar, Button, GlassPanel, Switch, TextField, useNarrow } from "@cma/ui";
import { useState, type FormEvent } from "react";
import { deleteRow, saveContact, saveOrder } from "./api.ts";
import {
  contactDraft,
  nextSort,
  reorder,
  validateContact,
  type Contact,
  type ContactDraft,
  type ContactErrors,
} from "./form.ts";
import {
  DeleteButton,
  LangField,
  MoveButtons,
  NoticeLines,
  Section,
  errorKey,
  type Notice,
  type Tx,
} from "./parts.tsx";
import { formatPhone } from "./phone.ts";
import tenant from "virtual:tenant";

export const MAX_CONTACTS = 6;
const LOCALES = tenant.i18n.locales;
const NAME_ID = "lp-contact-name";
const PHONE_ID = "lp-contact-phone";

/** Business card being edited; `id: null` means new. */
type Editing = { id: string | null } | null;

/** Business cards (contacts): list plus add/edit panel (side panel on desktop, bottom sheet on phones). */
export function ContactsSection({
  tx,
  lang,
  contacts,
  onContacts,
  onChanged,
}: {
  tx: Tx;
  lang: string;
  contacts: Contact[];
  onContacts: (next: Contact[]) => void;
  onChanged: () => void;
}) {
  const { t, text } = tx;
  const narrow = useNarrow();
  const [editing, setEditing] = useState<Editing>(null);
  const [session, setSession] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const full = contacts.length >= MAX_CONTACTS;
  const index = editing?.id ? contacts.findIndex((c) => c.id === editing.id) : -1;
  const current = index >= 0 ? contacts[index]! : null;

  const open = (id: string | null) => {
    setSession((n) => n + 1);
    setEditing({ id });
    setNotice(null);
  };

  const meta = (c: Contact) =>
    [text(c.title_i18n), c.phone ? formatPhone(c.phone) : null].filter(Boolean).join(" · ");

  return (
    <Section
      title={t("admin.landing.contacts.title")}
      actions={
        <Button aria-disabled={full || undefined} onClick={() => !full && open(null)}>
          {t("admin.landing.contacts.add")}
        </Button>
      }
    >
      {full ? <p className="lp-hint">{t("admin.landing.contacts.full", { max: MAX_CONTACTS })}</p> : null}
      {contacts.length ? (
        <ul className="lp-list" aria-label={t("admin.landing.contacts.listLabel")}>
          {contacts.map((c) => (
            <li key={c.id} className="lp-list__row">
              <Avatar name={c.full_name} locale={lang} />
              <span className="lp-list__text">
                <span className="lp-list__name">{c.full_name}</span>
                {meta(c) ? <span className="lp-list__meta">{meta(c)}</span> : null}
                <span className={c.show_whatsapp ? "lp-badge lp-badge--on" : "lp-badge"}>
                  {t(
                    c.show_whatsapp
                      ? "admin.landing.contacts.whatsappOn"
                      : "admin.landing.contacts.whatsappOff",
                  )}
                </span>
              </span>
              <Button variant="plain" onClick={() => open(c.id)}>
                {t("admin.landing.contacts.edit")}
                <span className="visually-hidden"> {c.full_name}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="secondary">{t("admin.landing.contacts.empty")}</p>
      )}
      <NoticeLines notice={notice} />
      <GlassPanel
        open={editing !== null && (editing.id === null || current !== null)}
        onClose={() => setEditing(null)}
        title={current ? current.full_name : t("admin.landing.contacts.addTitle")}
        closeLabel={t("common.close")}
        variant={narrow ? "sheet" : "side"}
      >
        {editing ? (
          <ContactForm
            key={session}
            tx={tx}
            lang={lang}
            contact={current}
            index={index}
            count={contacts.length}
            onSaved={(c, created) => {
              onContacts(created ? [...contacts, c] : contacts.map((x) => (x.id === c.id ? c : x)));
              if (created) setEditing({ id: c.id });
              onChanged();
            }}
            onMove={async (delta) => {
              const r = reorder(contacts, index, delta);
              if (!r) return null;
              await saveOrder("landing_contacts", r.changes);
              onContacts(r.items);
              onChanged();
              return index + delta;
            }}
            onDelete={async (c) => {
              await deleteRow("landing_contacts", c.id);
              onContacts(contacts.filter((x) => x.id !== c.id));
              setEditing(null);
              setNotice({ kind: "status", text: t("admin.landing.remove.done", { name: c.full_name }) });
              onChanged();
            }}
            nextSort={nextSort(contacts)}
          />
        ) : null}
      </GlassPanel>
    </Section>
  );
}

function ContactForm({
  tx,
  lang,
  contact,
  index,
  count,
  nextSort: sort,
  onSaved,
  onMove,
  onDelete,
}: {
  tx: Tx;
  lang: string;
  contact: Contact | null;
  index: number;
  count: number;
  nextSort: number;
  onSaved: (c: Contact, created: boolean) => void;
  onMove: (delta: -1 | 1) => Promise<number | null>;
  onDelete: (c: Contact) => Promise<void>;
}) {
  const { t } = tx;
  const [draft, setDraft] = useState<ContactDraft>(() => contactDraft(contact, LOCALES));
  const [errors, setErrors] = useState<ContactErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const update = (next: Partial<ContactDraft>) => setDraft((d) => ({ ...d, ...next }));
  const err = (k: keyof ContactErrors) => (errors[k] ? t(`admin.landing.errors.${errors[k]}`) : undefined);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const r = validateContact(draft);
    setErrors(r.errors);
    if (!r.values) {
      // The WhatsApp switch error has no field of its own: announce it and move to the phone field
      setNotice(r.errors.showWhatsapp ? { kind: "alert", text: t("admin.landing.errors.needsPhone") } : null);
      requestAnimationFrame(() =>
        (
          form.querySelector<HTMLElement>('[aria-invalid="true"]') ?? document.getElementById(PHONE_ID)
        )?.focus(),
      );
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const saved = await saveContact(contact?.id ?? null, r.values, sort);
      setDraft(contactDraft(saved, LOCALES));
      onSaved(saved, contact === null);
      setNotice({ kind: "status", text: t("admin.landing.contacts.saved", { name: saved.full_name }) });
    } catch (error) {
      setNotice({ kind: "alert", text: t(errorKey(error)) });
    } finally {
      setBusy(false);
    }
  }

  async function move(delta: -1 | 1) {
    setBusy(true);
    try {
      const position = await onMove(delta);
      if (position !== null && contact)
        setNotice({
          kind: "status",
          text: t("admin.landing.move.moved", { name: contact.full_name, position: position + 1 }),
        });
    } catch (error) {
      setNotice({ kind: "alert", text: t(errorKey(error, "order")) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="lp-form" noValidate onSubmit={(e) => void submit(e)}>
      <TextField
        id={NAME_ID}
        label={t("admin.landing.contacts.fullName")}
        autoComplete="off"
        required
        value={draft.fullName}
        error={err("fullName")}
        onChange={(e) => update({ fullName: e.currentTarget.value })}
      />
      <LangField
        tx={tx}
        lang={lang}
        label={t("admin.landing.contacts.jobTitle")}
        value={draft.title}
        onChange={(title) => update({ title })}
      />
      <TextField
        id={PHONE_ID}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        label={t("admin.landing.contacts.phone")}
        hint={t("admin.landing.phoneHint")}
        value={draft.phone}
        error={err("phone")}
        onChange={(e) => update({ phone: e.currentTarget.value })}
      />
      <TextField
        type="email"
        inputMode="email"
        autoComplete="off"
        label={t("admin.landing.contacts.email")}
        value={draft.email}
        error={err("email")}
        onChange={(e) => update({ email: e.currentTarget.value })}
      />
      <Switch
        label={t("admin.landing.contacts.showWhatsapp")}
        description={err("showWhatsapp") ?? t("admin.landing.contacts.showWhatsappHint")}
        checked={draft.showWhatsapp}
        onChange={(showWhatsapp) => update({ showWhatsapp })}
      />
      <div className="lp-actions">
        <Button type="submit" variant="primary" aria-disabled={busy || undefined}>
          {t(busy ? "admin.landing.saving" : "admin.landing.save")}
        </Button>
        {contact ? (
          <>
            <MoveButtons tx={tx} index={index} count={count} busy={busy} onMove={(d) => void move(d)} />
            <DeleteButton
              tx={tx}
              name={contact.full_name}
              busy={busy}
              onConfirm={async () => {
                setBusy(true);
                try {
                  await onDelete(contact);
                } catch (error) {
                  setNotice({ kind: "alert", text: t(errorKey(error, "delete")) });
                  setBusy(false);
                }
              }}
            />
          </>
        ) : null}
      </div>
      <NoticeLines notice={notice} />
    </form>
  );
}
