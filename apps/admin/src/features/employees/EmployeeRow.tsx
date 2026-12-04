import { Avatar, Button, IconButton, StatusPill } from "@cma/ui";
import type { ReactNode } from "react";
import { EditIcon, MinusIcon, WarningIcon } from "./icons.tsx";
import { loginKey, maskedPhone, type Employee } from "./logic.ts";
import { useText } from "./useText.ts";

/**
 * Liste satırı: ad, maskeli telefon (yalnızca son 4 hane bilinir), giriş anahtarı rozeti (çakışmada
 * kırmızı ve "çakışıyor" yazılı), son seçim ve eylemler. Anonimleştirilmiş satırda eylem yoktur.
 */
export function EmployeeRow({
  employee: e,
  conflict,
  lastSelectedAt,
  now,
  onEdit,
  onDeactivate,
  onActivate,
}: {
  employee: Employee;
  conflict: boolean;
  lastSelectedAt: string | undefined;
  now: Date;
  onEdit: () => void;
  onDeactivate: () => void;
  onActivate: () => void;
}) {
  const { t, lang, nameOf, lastText } = useText();
  const name = nameOf(e);
  const anonymized = !!e.anonymized_at;

  let status: ReactNode;
  if (anonymized) status = <StatusPill tone="neutral">{t("admin.employees.row.anonymized")}</StatusPill>;
  else if (!e.is_active) status = <StatusPill tone="neutral">{t("admin.employees.row.inactive")}</StatusPill>;
  else if (conflict)
    status = <span className="emp-row__cannot">{t("admin.employees.last.cannotLogin")}</span>;
  else status = <span>{lastText(lastSelectedAt, now)}</span>;

  return (
    <li className={e.is_active ? "emp-row" : "emp-row emp-row--inactive"} data-employee-id={e.id}>
      <Avatar name={anonymized ? "?" : name} locale={lang} />
      <span className="emp-row__text">
        <span className="emp-row__name">{name}</span>
        {anonymized ? null : (
          <span className="emp-row__phone">
            <span aria-hidden="true">{maskedPhone(e.phone_last4)}</span>
            <span className="visually-hidden">
              {t("admin.employees.row.phone", { last4: e.phone_last4 })}
            </span>
          </span>
        )}
      </span>
      <span className="emp-row__meta">
        {anonymized ? null : (
          <StatusPill
            className="emp-row__key"
            tone={conflict && e.is_active ? "danger" : "neutral"}
            icon={conflict && e.is_active ? <WarningIcon /> : undefined}
          >
            <span>
              <span className="visually-hidden">{t("admin.employees.row.key")}: </span>
              {loginKey(e.last_name, e.phone_last4, lang)}
              {conflict && e.is_active ? ` · ${t("admin.employees.row.conflict")}` : null}
            </span>
          </StatusPill>
        )}
        <span className="emp-row__status">{status}</span>
      </span>
      <span className="emp-row__actions">
        {anonymized ? null : (
          <>
            <IconButton
              label={t("admin.employees.row.edit", { name })}
              icon={<EditIcon />}
              aria-haspopup="dialog"
              onClick={onEdit}
            />
            {e.is_active ? (
              <IconButton
                label={t("admin.employees.row.deactivate", { name })}
                icon={<MinusIcon />}
                variant="destructive"
                aria-haspopup="dialog"
                onClick={onDeactivate}
              />
            ) : (
              <Button aria-label={t("admin.employees.row.activateLabel", { name })} onClick={onActivate}>
                {t("admin.employees.row.activate")}
              </Button>
            )}
          </>
        )}
      </span>
    </li>
  );
}
