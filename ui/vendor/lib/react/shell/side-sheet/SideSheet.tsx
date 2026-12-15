import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { useControllableState, useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { Icon, dirOf, type Size } from "../internal";
import "./side-sheet.css";

// Scroll lock shared by every open side sheet (nested sheets: first locks, last unlocks).
let locks = 0;
let saved: string | null = null;
function lock() {
  if (locks++ > 0) return;
  const html = document.documentElement;
  saved = html.style.overflow;
  html.style.overflow = "hidden";
}
function unlock() {
  if (--locks > 0) return;
  locks = 0;
  document.documentElement.style.overflow = saved ?? "";
  saved = null;
}

type Phase = "closed" | "open" | "closing";

export interface SideSheetProps {
  /** Open state (controlled). */
  open?: boolean;
  /** Initial state when uncontrolled (default false). */
  defaultOpen?: boolean;
  /** Called with false on Esc, the close button, a backdrop click . */
  onOpenChange?: (open: boolean) => void;
  /** Required accessible name, shown as the header title unless `hideTitle`. */
  title: ReactNode;
  /** Keep the title for screen readers only (e.g. a navigation drawer). */
  hideTitle?: boolean;
  /** Line under the title. */
  description?: ReactNode;
  /** Edge it slides from. start/end follow the text direction (start = left in English, right in Arabic). Default "end". */
  side?: "start" | "end" | "left" | "right";
  /** Width: sm 320px, md 400px (default), lg 560px, or "full" (whole screen). Always leaves a 48px strip on phones except "full". */
  size?: Size | "full";
  /** Sticky footer (actions). */
  footer?: ReactNode;
  /** Hide the × button (Esc and the backdrop still close). */
  hideClose?: boolean;
  /** Accessible name of the × button (default "Close"). */
  closeLabel?: string;
  /** Content. */
  children?: ReactNode;
  /** Extra class on the panel. */
  className?: string;
  /** Style on the panel. */
  style?: CSSProperties;
  /** Called once the close animation has finished and focus has returned. */
  onAfterClose?: () => void;
}

/**
 * Drawer that slides in from the left or right edge (the library's `BottomSheet` is the bottom one).
 * Built on the native `<dialog>`: the page behind is inert, focus moves in and is trapped, Esc closes,
 * and focus goes back to the trigger. Initial focus: `[data-autofocus]`, else the panel itself.
 */
export function SideSheet({
  open,
  defaultOpen = false,
  onOpenChange,
  title,
  hideTitle = false,
  description,
  side = "end",
  size = "md",
  footer,
  hideClose = false,
  closeLabel = "Close",
  children,
  className,
  style,
  onAfterClose,
}: SideSheetProps) {
  const [isOpen, setOpen] = useControllableState(open, defaultOpen, onOpenChange, "SideSheet");
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("closed");
  const [physical, setPhysical] = useState<"left" | "right">("right");
  const returnFocus = useRef<HTMLElement | null>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();
  const descId = useId();

  const release = (keepPainting: boolean) => {
    const d = ref.current;
    if (!d) return;
    const had = d.contains(document.activeElement);
    if (d.open) d.close();
    unlock();
    if (keepPainting) d.show();
    const t = returnFocus.current;
    if (t && t.isConnected && (had || document.activeElement === document.body || !document.activeElement)) t.focus({ preventScroll: true });
  };

  useIsoLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && phase !== "open") {
      if (phase === "closed") returnFocus.current = document.activeElement as HTMLElement | null;
      const rtl = dirOf(d) === "rtl";
      setPhysical(side === "left" || side === "right" ? side : (side === "start") !== rtl ? "left" : "right");
      if (d.open) d.close();
      d.showModal();
      (d.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus({ preventScroll: true });
      lock();
      setPhase("open");
    } else if (!isOpen && phase === "open") {
      release(!reduced);
      setPhase(reduced ? "closed" : "closing");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (phase !== "closing") return;
    const t = window.setTimeout(() => setPhase((p) => (p === "closing" ? "closed" : p)), 500);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== "closed") return;
    if (ref.current?.open) ref.current.close();
    if (returnFocus.current) {
      returnFocus.current = null;
      onAfterClose?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(
    () => () => {
      if (ref.current?.open) unlock();
    },
    [],
  );

  const close = () => setOpen(false);
  const off = physical === "left" ? "-100%" : "100%";
  const showing = isOpen || phase !== "closed";

  return (
    <dialog
      ref={ref}
      className="lk-ssheet"
      data-phase={phase}
      data-side={physical}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      aria-modal="true"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={() => {
        if (phase === "open" && !ref.current?.open) {
          unlock();
          setPhase("closed");
          setOpen(false);
        }
      }}
      onPointerDown={(e) => {
        downOnBackdrop.current = (e.target as HTMLElement).classList.contains("lk-ssheet__backdrop");
      }}
      onClick={(e) => {
        if (downOnBackdrop.current && (e.target as HTMLElement).classList.contains("lk-ssheet__backdrop")) close();
        downOnBackdrop.current = false;
      }}
    >
      {showing && (
        <>
          <motion.div
            className="lk-ssheet__backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === "closing" ? 0 : 1 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
          />
          <motion.div
            ref={panel}
            tabIndex={-1}
            className={cx("lk-ssheet__panel", className)}
            data-size={size}
            style={style}
            initial={reduced ? { opacity: 0 } : { x: off }}
            animate={phase === "closing" ? (reduced ? { opacity: 0 } : { x: off }) : { x: 0, opacity: 1 }}
            transition={reduced ? { duration: 0.1 } : phase === "closing" ? { duration: 0.22, ease: [0.4, 0, 1, 1] } : { type: "spring", ...springs.surface }}
            onAnimationComplete={() => {
              if (phase === "closing") setPhase("closed");
            }}
          >
            <header className="lk-ssheet__header" data-hidden={hideTitle || undefined}>
              <div className="lk-ssheet__heading">
                <h2 id={titleId} className={cx("lk-ssheet__title", hideTitle && "lk-sr-only")}>
                  {title}
                </h2>
                {description != null && (
                  <p id={descId} className={cx("lk-ssheet__desc", hideTitle && "lk-sr-only")}>
                    {description}
                  </p>
                )}
              </div>
              {!hideClose && (
                <button type="button" className="lk-ssheet__close" aria-label={closeLabel} onClick={close}>
                  {Icon.close()}
                </button>
              )}
            </header>
            <div className="lk-ssheet__body">{children}</div>
            {footer != null && <footer className="lk-ssheet__footer">{footer}</footer>}
          </motion.div>
        </>
      )}
    </dialog>
  );
}
