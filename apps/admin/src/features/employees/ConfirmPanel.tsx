import { Button, GlassPanel } from "@cma/ui";
import { useEffect } from "react";
import { useText } from "./useText.ts";

const CANCEL_ID = "emp-confirm-cancel";

/**
 * Onay penceresi (`GlassPanel`, yerel `<dialog>`). Açılınca odak "Vazgeç"te; kapanınca tetikleyen öğeye
 * döner. İşlem başarılıysa tetikleyen öğe kalkabilir: ekran odağı ayrıca yerleştirir.
 */
export function ConfirmPanel({
  open,
  narrow,
  title,
  body,
  yesLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  narrow: boolean;
  title: string;
  body: string;
  yesLabel: string;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useText();

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => document.getElementById(CANCEL_ID)?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  return (
    <GlassPanel
      open={open}
      onClose={onClose}
      title={title}
      closeLabel={t("common.close")}
      variant={narrow ? "sheet" : "side"}
      footer={
        open ? (
          <>
            <Button id={CANCEL_ID} onClick={onClose}>
              {t("admin.employees.confirm.no")}
            </Button>
            <Button
              variant="destructive"
              aria-disabled={busy || undefined}
              onClick={() => !busy && onConfirm()}
            >
              {busy ? t("admin.employees.confirm.working") : yesLabel}
            </Button>
          </>
        ) : null
      }
    >
      {open ? (
        <>
          <p className="emp-confirm__body">{body}</p>
          {error ? (
            <p role="alert" className="emp-error">
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </GlassPanel>
  );
}
