import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "../util.ts";
import { IconButton } from "./Button.tsx";
import { CloseIcon } from "./icons.tsx";

export type GlassPanelProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Kapat düğmesinin erişilebilir adı (sözlükten). */
  closeLabel: string;
  /** `side`: sağdan açılan panel (masaüstü), `sheet`: alttan açılan sayfa (mobil). */
  variant?: "side" | "sheet";
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Yan panel / alt sayfa. Yerel `<dialog>` + `showModal()`: odak hapsi, Esc ile kapanma ve arka
 * planın `inert` olması tarayıcıdan gelir. Kapanınca odak paneli açan öğeye döner; kapanırken odak
 * bilerek başka yere taşındıysa (sayfa geçişi) ona dokunulmaz.
 */
export function GlassPanel({
  open,
  onClose,
  title,
  closeLabel,
  variant = "side",
  children,
  footer,
  className,
}: GlassPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={cx("cma-panel", `cma-panel--${variant}`, className)}
      onClose={() => {
        // close olayı bir sonraki görevde gelir. Panel bu arada yeniden açıldıysa (hızlı yeniden
        // seçim) bu gecikmiş olay yeni oturumu kapatmamalı (#97).
        if (ref.current?.open) return;
        // Bu arada odak bilerek başka yere taşındıysa
        // (ör. sayfa geçişinde yeni başlığa) geri çekme; yalnızca odak kaybolduysa ya da hâlâ
        // panelin içindeyse açan öğeye dön.
        const active = document.activeElement;
        if (!active || active === document.body || ref.current?.contains(active)) {
          opener.current?.focus();
        }
        opener.current = null;
        onClose();
      }}
    >
      <div className="cma-panel__surface">
        <header className="cma-panel__header">
          <h2 id={titleId} className="cma-panel__title">
            {title}
          </h2>
          <IconButton
            label={closeLabel}
            icon={<CloseIcon />}
            variant="plain"
            onClick={() => ref.current?.close()}
          />
        </header>
        <div className="cma-panel__body">{children}</div>
        {footer ? <footer className="cma-panel__footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
