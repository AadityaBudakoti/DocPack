import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useIsoLayoutEffect } from "../hooks";
import { motion, useDragControls, type PanInfo } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./dialog.css";

// ---------------------------------------------------------------------------
// Scroll lock shared by nested dialogs: only the first locks, only the last unlocks.

let lockCount = 0;
let saved: { overflow: string; paddingRight: string } | null = null;

function lockScroll() {
  if (lockCount++ > 0) return;
  const html = document.documentElement;
  const scrollbar = window.innerWidth - html.clientWidth;
  saved = { overflow: html.style.overflow, paddingRight: html.style.paddingRight };
  html.style.overflow = "hidden";
  // Keep the page from shifting sideways when the scrollbar disappears.
  if (scrollbar > 0) html.style.paddingRight = `${scrollbar}px`;
}

function unlockScroll() {
  if (--lockCount > 0 || !saved) return;
  const html = document.documentElement;
  html.style.overflow = saved.overflow;
  html.style.paddingRight = saved.paddingRight;
  saved = null;
}

// ---------------------------------------------------------------------------

export interface DialogProps {
  /** Whether it is shown (controlled). */
  open: boolean;
  /** Called with the new open state; `false` when it is dismissed (close button, Escape, backdrop). */
  onOpenChange: (open: boolean) => void;
  /** Required: every dialog needs an accessible name. Hide it visually with `hideTitle`. */
  title: ReactNode;
  /** Hide the visible title (it still names the dialog for screen readers). */
  hideTitle?: boolean;
  /** Text under the title; also the dialog's accessible description. */
  description?: ReactNode;
  /** Dialog body. */
  children?: ReactNode;
  /** Buttons row, aligned to the end. */
  footer?: ReactNode;
  /**
   * "dialog": centred card. "sheet": slides up from the bottom, drag the handle down to close.
   */
  variant?: "dialog" | "sheet";
  /**
   * false: Esc and clicking outside do nothing (use for required decisions).
   * Also switches the role to "alertdialog".
   */
  dismissible?: boolean;
  /** Max width in px. */
  width?: number;
  /** Extra class on the root element. */
  className?: string;
  /**
   * Called after the close animation finishes and focus has returned.
   * Initial focus: the first focusable element, or put `data-autofocus` on the one you want
   * (for destructive confirmations, the safe choice).
   */
  onAfterClose?: () => void;
}

type Phase = "closed" | "open" | "closing";

export function Dialog({
  open,
  onOpenChange,
  title,
  hideTitle = false,
  description,
  children,
  footer,
  variant = "dialog",
  dismissible = true,
  width,
  className,
  onAfterClose,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("closed");
  const returnFocus = useRef<HTMLElement | null>(null);
  const pointerDownOnBackdrop = useRef(false);
  const dragControls = useDragControls();
  const titleId = useId();
  const descId = useId();
  const isSheet = variant === "sheet";

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // Whether this dialog holds one of the shared scroll locks. Kept here rather than read
  // from the element: on unmount React has already detached `ref` before cleanups run.
  const holdsLock = useRef(false);
  const takeLock = () => {
    if (holdsLock.current) return;
    holdsLock.current = true;
    lockScroll();
  };
  const dropLock = () => {
    if (!holdsLock.current) return;
    holdsLock.current = false;
    unlockScroll();
  };

  /**
   * Leave modal mode the moment closing starts: page becomes interactive again, scroll
   * unlocks and focus returns immediately, instead of after the exit animation. The
   * dialog is re-shown non-modally just to paint the exit animation.
   */
  const releaseModal = (keepPainting: boolean) => {
    const d = ref.current;
    if (!d) return;
    const hadFocusInside = d.contains(document.activeElement);
    if (d.open) d.close();
    dropLock();
    // show() runs the dialog focusing steps (it would pull focus back inside), so re-show
    // first and restore focus after.
    if (keepPainting) d.show();
    const target = returnFocus.current;
    if (target && target.isConnected && (hadFocusInside || document.activeElement === document.body || !document.activeElement)) {
      target.focus({ preventScroll: true });
    }
  };

  // Open: show as modal (top layer, inert page, focus moves inside).
  useIsoLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && phase !== "open") {
      if (phase === "closed") returnFocus.current = document.activeElement as HTMLElement | null;
      if (d.open) d.close(); // reopened mid-exit: switch back from non-modal
      d.showModal();
      // React's autoFocus runs before showModal() and gets overridden by the dialog
      // focusing steps; data-autofocus (or the native attribute) picks the element instead.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      takeLock();
      setPhase("open");
    } else if (!open && phase === "open") {
      releaseModal(!reduced);
      setPhase(reduced ? "closed" : "closing");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Safety net: if animation frames stop (background tab, busy GPU) the exit animation's
  // completion callback may never fire. Finish closing on a timer regardless.
  useEffect(() => {
    if (phase !== "closing") return;
    const t = window.setTimeout(() => setPhase((p) => (p === "closing" ? "closed" : p)), 450);
    return () => window.clearTimeout(t);
  }, [phase]);

  // Exit animation finished (or skipped). Only on a change into "closed": on the first
  // render phase is "closed" too, and a dialog mounted with open=true has already been
  // shown by the layout effect above, so closing it here would dismiss it straight away.
  const prevPhase = useRef<Phase>(phase);
  useEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = phase;
    if (phase !== "closed" || was === "closed") return;
    const d = ref.current;
    if (d?.open) d.close();
    if (returnFocus.current) {
      returnFocus.current = null;
      onAfterClose?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Unmounting while open (route change, or the parent stops rendering it) must not leave
  // the page locked, and focus goes back where it came from if it was inside.
  useEffect(
    () => () => {
      if (!holdsLock.current) return;
      dropLock();
      const target = returnFocus.current;
      const active = document.activeElement;
      if (target && target.isConnected && (!active || active === document.body || !active.isConnected)) {
        target.focus({ preventScroll: true });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const requestClose = () => {
    if (dismissible) onOpenChange(false);
  };

  return (
    <dialog
      ref={ref}
      className={cx("lk-dialog", className)}
      data-variant={variant}
      data-phase={phase}
      role={dismissible ? undefined : "alertdialog"}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      aria-modal="true"
      onKeyDown={(e) => {
        // Handle Esc ourselves. Relying on the native "cancel" event is unreliable: after a
        // page cancels one close request, Chrome may swallow the next Esc entirely.
        // Inner widgets that use Esc (menus, the palette's search) preventDefault first.
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          requestClose();
        }
      }}
      onCancel={(e) => {
        // Other close requests (e.g. Android back gesture): animate out instead of an instant close.
        e.preventDefault();
        requestClose();
      }}
      onClose={() => {
        // The browser closed it on its own while modal (not via releaseModal). Sync state.
        if (phaseRef.current === "open" && !ref.current?.open) {
          dropLock();
          setPhase("closed");
          onOpenChange(false);
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdrop.current = (e.target as HTMLElement).classList.contains("lk-dialog__backdrop");
      }}
      onClick={(e) => {
        // Only a click that started AND ended on the backdrop closes. Selecting text
        // inside the dialog and releasing outside must not dismiss it.
        if (pointerDownOnBackdrop.current && (e.target as HTMLElement).classList.contains("lk-dialog__backdrop")) {
          requestClose();
        }
        pointerDownOnBackdrop.current = false;
      }}
    >
      {/* Content exists before showModal() runs, so the browser can move focus into it
          (first focusable element, or one marked data-autofocus). */}
      {(open || phase !== "closed") && (
        <>
          <motion.div
            className="lk-dialog__backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === "closing" ? 0 : 1 }}
            transition={{ duration: reduced ? 0 : phase === "closing" ? 0.16 : 0.24 }}
          />
          <motion.div
            className="lk-dialog__panel lk-glass"
            style={width ? { maxWidth: width } : undefined}
            initial={reduced ? { opacity: 0 } : isSheet ? { y: "100%" } : { opacity: 0, scale: 0.94, y: 8 }}
            animate={
              phase === "closing"
                ? reduced
                  ? { opacity: 0 }
                  : isSheet
                    ? { y: "100%" }
                    : { opacity: 0, scale: 0.96, y: 4 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            transition={
              reduced
                ? { duration: 0.12 }
                : phase === "closing"
                  ? { duration: isSheet ? 0.26 : 0.16, ease: [0.4, 0, 1, 1] } // dismissals are quick
                  : { type: "spring", ...springs.surface }
            }
            onAnimationComplete={() => {
              if (phase === "closing") setPhase("closed");
            }}
            drag={isSheet && dismissible && !reduced ? "y" : false}
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.9 }}
            onDragEnd={(_, info: PanInfo) => {
              if (info.offset.y > 120 || info.velocity.y > 600) requestClose();
            }}
          >
            {isSheet && (
              <div
                className="lk-dialog__handle"
                onPointerDown={(e) => dismissible && dragControls.start(e)}
                aria-hidden="true"
              >
                <span />
              </div>
            )}
            <header className="lk-dialog__header">
              <h2 id={titleId} className={cx("lk-dialog__title", hideTitle && "lk-sr-only")}>
                {title}
              </h2>
              {description && (
                <p id={descId} className="lk-dialog__desc">
                  {description}
                </p>
              )}
            </header>
            {children != null && <div className="lk-dialog__body">{children}</div>}
            {footer != null && <footer className="lk-dialog__footer">{footer}</footer>}
          </motion.div>
        </>
      )}
    </dialog>
  );
}
