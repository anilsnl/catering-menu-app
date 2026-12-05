import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type Ref, type RefObject } from "react";
import { cx } from "../util.ts";
import { IconButton } from "./Button.tsx";
import { CloseIcon } from "./icons.tsx";

export type GlassPanelProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /**
   * The title heading. It can take focus from script only (`tabIndex=-1`): when the screen swaps the panel's
   * content in place, it moves focus here so the new title is announced (WCAG 2.4.3).
   */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Kapat düğmesinin erişilebilir adı (sözlükten). */
  closeLabel: string;
  /** `side`: sağdan açılan panel (masaüstü), `sheet`: alttan açılan sayfa (mobil). */
  variant?: "side" | "sheet";
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Returns focus to the element that opened the panel, unless it was deliberately moved elsewhere while closing
 * (e.g. a route change focusing the new heading): only when focus was lost or is still inside the panel.
 */
/** Elements that can be the panel's initial focus: real controls, not containers. */
const CONTROL = 'a[href], button, input, select, textarea, [tabindex="0"]';
const CLOSE = "cma-panel__close";

function restoreFocus(dialog: HTMLDialogElement, opener: HTMLElement | null) {
  const active = document.activeElement;
  if (!active || active === document.body || dialog.contains(active)) opener?.focus();
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Only the body scrolls (the header and footer stay in view), so keyboard users must be able to scroll it. When it
 * overflows and has nothing focusable inside, it becomes a Tab stop itself, like the keyboard-focusable scrollers some
 * browsers provide natively (WCAG 2.1.1). Otherwise it stays out of the Tab order.
 */
function useKeyboardScrollableBody(): RefObject<HTMLDivElement | null> {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const update = () => {
      if (el.scrollHeight > el.clientHeight && !el.querySelector(FOCUSABLE)) el.setAttribute("tabindex", "0");
      else el.removeAttribute("tabindex");
    };
    update();
    const resized = new ResizeObserver(update);
    resized.observe(el);
    const changed = new MutationObserver(update);
    changed.observe(el, { childList: true, subtree: true, characterData: true });
    // An image that finishes loading makes the content taller without resizing the body or changing the DOM.
    el.addEventListener("load", update, true);
    return () => {
      resized.disconnect();
      changed.disconnect();
      el.removeEventListener("load", update, true);
    };
  }, []);
  return body;
}

/**
 * Side panel / bottom sheet. Native `<dialog>` + `showModal()`: the browser provides the focus trap, Esc to close
 * and an inert background. However it closes (Esc, close button, `open={false}`, or the screen removing it while
 * open), it goes through `close()` and focus returns to the element that opened it.
 */
export function GlassPanel({
  open,
  onClose,
  title,
  titleRef,
  closeLabel,
  variant = "side",
  children,
  footer,
  className,
}: GlassPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const body = useKeyboardScrollableBody();
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // The browser focuses the first focusable element. That would be the title (focusable from script, no visible
      // ring) or, in Chrome, a scrollable container. Start on a control instead: the close button, unless the
      // browser already picked one. Screens that want another control focus it after opening.
      const heading = dialog.querySelector<HTMLElement>(".cma-panel__title");
      heading?.removeAttribute("tabindex");
      dialog.showModal();
      heading?.setAttribute("tabindex", "-1");
      if (!document.activeElement?.matches(CONTROL)) dialog.querySelector<HTMLElement>(`.${CLOSE}`)?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Screens often drop an open panel from the tree (e.g. after navigating away from `?yemek=`). Close it here,
  // while the dialog is still in the document (layout cleanup runs before React removes the node), so it leaves
  // the top layer the regular way and focus goes back to the opener instead of falling to <body> (#119).
  // React ignores the late `close` event of an unmounted tree, so `onClose` is not called: the screen already
  // knows the panel is gone.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => {
      if (!dialog?.open) return;
      dialog.close();
      restoreFocus(dialog, opener.current);
      opener.current = null;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={cx("cma-panel", `cma-panel--${variant}`, className)}
      onClose={() => {
        // close olayı bir sonraki görevde gelir. Panel bu arada yeniden açıldıysa (hızlı yeniden
        // seçim) bu gecikmiş olay yeni oturumu kapatmamalı (#97).
        if (ref.current?.open) return;
        if (ref.current) restoreFocus(ref.current, opener.current);
        opener.current = null;
        onClose();
      }}
    >
      <div className="cma-panel__surface">
        <header className="cma-panel__header">
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="cma-panel__title">
            {title}
          </h2>
          <IconButton
            label={closeLabel}
            icon={<CloseIcon />}
            className={CLOSE}
            variant="plain"
            onClick={() => ref.current?.close()}
          />
        </header>
        <div ref={body} className="cma-panel__body">
          {children}
        </div>
        {footer ? <footer className="cma-panel__footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
