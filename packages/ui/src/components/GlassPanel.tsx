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
  'a[href], area[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, iframe, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

/** Whether `el` contains something a keyboard user can Tab to (visible, not inert). */
function hasTabStop(el: HTMLElement): boolean {
  return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].some(
    (n) => !n.closest("[inert]") && (typeof n.checkVisibility !== "function" || n.checkVisibility()),
  );
}

/**
 * Only the body scrolls (the header and footer stay in view), so keyboard users must be able to scroll it. When it
 * overflows and has nothing focusable inside, it becomes a Tab stop itself, like the keyboard-focusable scrollers some
 * browsers provide natively (WCAG 2.1.1), and a region named by the panel title so screen readers say what it is.
 * Otherwise it stays out of the Tab order. Re-checked once per frame after a resize, a DOM change or an image load.
 */
function useKeyboardScrollableBody(labelId: string): RefObject<HTMLDivElement | null> {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (el.scrollHeight > el.clientHeight && !hasTabStop(el)) {
        el.setAttribute("tabindex", "0");
        el.setAttribute("role", "region");
        el.setAttribute("aria-labelledby", labelId);
      } else {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-labelledby");
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const resized = new ResizeObserver(schedule);
    resized.observe(el);
    const changed = new MutationObserver(schedule);
    changed.observe(el, { childList: true, subtree: true, characterData: true });
    // An image that finishes loading makes the content taller without resizing the body or changing the DOM.
    el.addEventListener("load", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      changed.disconnect();
      el.removeEventListener("load", schedule, true);
    };
  }, [labelId]);
  return body;
}

/**
 * Keeps an open panel inside the visual viewport. iOS Safari (and Android Chrome without
 * `interactive-widget=resizes-content`) does not shrink the layout viewport for the on-screen keyboard, so a pinned
 * footer would sit behind it. The insets are exposed as `--panel-vv-top` / `--panel-vv-bottom` for the CSS. Pinch zoom
 * also changes the visual viewport; it is ignored (scale ≠ 1). Needs a check on a real iPhone; desktop browsers have
 * no on-screen keyboard.
 */
function useVisualViewportInsets(dialog: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    const el = dialog.current;
    const viewport = window.visualViewport;
    if (!el || !viewport || !open) return;
    const update = () => {
      const zoomed = Math.abs(viewport.scale - 1) > 0.01;
      const top = zoomed ? 0 : Math.max(0, viewport.offsetTop);
      const bottom = zoomed ? 0 : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      el.style.setProperty("--panel-vv-top", `${Math.round(top)}px`);
      el.style.setProperty("--panel-vv-bottom", `${Math.round(bottom)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      el.style.removeProperty("--panel-vv-top");
      el.style.removeProperty("--panel-vv-bottom");
    };
  }, [dialog, open]);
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
  const titleId = useId();
  const body = useKeyboardScrollableBody(titleId);
  useVisualViewportInsets(ref, open);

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
