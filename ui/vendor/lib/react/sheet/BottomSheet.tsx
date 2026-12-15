import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./sheet.css";

export interface BottomSheetProps {
  /** Whether it is shown (controlled). */
  open: boolean;
  /** Called with the new open state; `false` when it is dismissed (close button, Escape, backdrop). */
  onOpenChange: (open: boolean) => void;
  /** Sheet title; also its accessible name. */
  title: string;
  /** Hide the visible title (it still names the dialog for screen readers). */
  hideTitle?: boolean;
  /** Sheet content (scrolls inside the sheet). */
  children: ReactNode;
  /** Heights the sheet snaps to, as fractions of the container. Default [0.5, 0.92]. */
  detents?: number[];
  /** Start at this detent index. */
  initialDetent?: number;
  /** Fill the nearest positioned ancestor (a phone frame, a panel) instead of the viewport. */
  contained?: boolean;
  /** Show a dimming backdrop and make the rest inert (modal). Default true. */
  modal?: boolean;
  /** Extra class on the root element. */
  className?: string;
}

/**
 * iOS-style bottom sheet: drag the grabber to resize between detents or flick down
 * to close; Esc closes; focus moves in and returns. Works inside a container.
 */
export function BottomSheet({ open, onOpenChange, title, hideTitle, children, detents = [0.5, 0.92], initialDetent = 0, contained, modal = true, className }: BottomSheetProps) {
  const reduced = useReducedMotion();
  const controls = useDragControls();
  const [detent, setDetent] = useState(initialDetent);
  const [h, setH] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setDetent(initialDetent);
    returnTo.current = document.activeElement as HTMLElement | null;
    const measure = () => setH((contained ? rootRef.current?.parentElement?.clientHeight : window.innerHeight) ?? window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    const id = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    return () => {
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(id);
      const t = returnTo.current;
      if (t?.isConnected) t.focus({ preventScroll: true });
    };
  }, [open, contained, initialDetent]);

  const heightFor = (i: number) => Math.round((detents[i] ?? detents[detents.length - 1] ?? 0.5) * h);

  return (
    <div ref={rootRef} className={cx("lk-sheetroot", contained && "lk-sheetroot--contained")} data-open={open || undefined}>
      <AnimatePresence>
        {open && (
          <>
            {modal && (
              <motion.div
                className="lk-bsheet__backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.2 }}
                onClick={() => onOpenChange(false)}
              />
            )}
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal={modal || undefined}
              aria-labelledby={titleId}
              tabIndex={-1}
              className={cx("lk-bsheet lk-glass", className)}
              style={{ height: h ? heightFor(detent) : undefined }}
              initial={reduced ? { opacity: 0 } : { y: "100%" }}
              animate={reduced ? { opacity: 1 } : { y: 0, height: h ? heightFor(detent) : undefined }}
              exit={reduced ? { opacity: 0 } : { y: "100%", transition: { duration: 0.22, ease: [0.32, 0.72, 0, 1] } }}
              transition={{ type: "spring", stiffness: 420, damping: 42 }}
              drag={reduced ? false : "y"}
              dragControls={controls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.08, bottom: 0.6 }}
              onDragEnd={(_, info) => {
                const v = info.velocity.y;
                const off = info.offset.y;
                if (v > 600 || off > heightFor(detent) * 0.35) {
                  if (detent > 0 && v < 1200 && off < heightFor(detent) * 0.6) setDetent(detent - 1);
                  else onOpenChange(false);
                } else if (v < -500 || off < -60) setDetent(Math.min(detents.length - 1, detent + 1));
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  onOpenChange(false);
                }
                if (e.key === "Tab" && modal) {
                  // Keep Tab inside the sheet.
                  const f = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),[href],input:not(:disabled),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []);
                  if (!f.length) return;
                  const first = f[0]!;
                  const last = f[f.length - 1]!;
                  if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                  } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                  }
                }
              }}
            >
              <div className="lk-bsheet__grab" onPointerDown={(e) => controls.start(e)} aria-hidden="true">
                <span />
              </div>
              <div className="lk-bsheet__head" data-hidden={hideTitle || undefined}>
                <h2 id={titleId} className="lk-bsheet__title">{title}</h2>
                <button type="button" className="lk-bsheet__close" aria-label="Close" onClick={() => onOpenChange(false)}>
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6.5 6.5 7 7M13.5 6.5l-7 7" /></svg>
                </button>
              </div>
              {detents.length > 1 && (
                <button type="button" className="lk-sr-only" onClick={() => setDetent(detent === detents.length - 1 ? 0 : detents.length - 1)}>
                  {detent === detents.length - 1 ? "Shrink sheet" : "Expand sheet"}
                </button>
              )}
              <div className="lk-bsheet__body">{children}</div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
