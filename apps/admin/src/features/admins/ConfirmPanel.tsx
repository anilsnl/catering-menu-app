import { Button, GlassPanel } from "@cma/ui";
import { useEffect } from "react";
import { useText } from "./useText.ts";

const CANCEL_ID = "adm-confirm-cancel";

/**
 * Onay penceresi (`GlassPanel`, yerel `<dialog>`). Açılınca odak "Vazgeç"te; kapanınca tetikleyen
 * öğeye döner (GlassPanel). İşlem başarılıysa tetikleyen öğe kalkabilir: sayfa odağı ayrıca yerleştirir.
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
      className="adm-confirm"
      footer={
        open ? (
          <>
            <Button id={CANCEL_ID} onClick={onClose}>
              {t("admin.admins.confirm.no")}
            </Button>
            <Button
              variant="destructive"
              aria-disabled={busy || undefined}
              onClick={() => !busy && onConfirm()}
            >
              {busy ? t("admin.admins.confirm.working") : yesLabel}
            </Button>
          </>
        ) : null
      }
    >
      {open ? (
        <>
          <p className="adm-confirm__body">{body}</p>
          {error ? (
            <p role="alert" className="adm-error">
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </GlassPanel>
  );
}
