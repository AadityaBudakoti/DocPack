import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { tabbables } from "../shared";
import "../effects.css";
import "./expandable-card.css";

export interface ExpandableCardProps {
  /** Card title; becomes the dialog's heading when expanded. */
  title: string;
  /** Short line under the title (e.g. a category or date). */
  subtitle?: ReactNode;
  /** Artwork shown at the top of the card and, larger, in the expanded view. Decorative. */
  media?: ReactNode;
  /** Short extra text on the collapsed card. Keep it to phrasing content (no links or buttons): the card is one button. */
  preview?: ReactNode;
  /** The detail shown when expanded: any content, including links and buttons. */
  children: ReactNode;
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. Default false. */
  defaultOpen?: boolean;
  /** Called when it opens or closes (click, Esc, backdrop, close button). */
  onOpenChange?: (open: boolean) => void;
  /** Accessible name of the close button. Default "Close". */
  closeLabel?: string;
  /** Width of the expanded view in px. Default 640. */
  maxWidth?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * A card that grows into a larger detail view: the card, its artwork and its
 * title morph into place (shared-element layout animation) while the rest
 * fades in. The expanded view is a modal dialog: focus moves into it, Tab is
 * kept inside, Esc or the backdrop closes it, and focus returns to the card.
 * It inherits the card's theme and direction. Reduce Motion: no morph, it
 * simply appears.
 */
export function ExpandableCard({ title, subtitle, media, preview, children, open: openProp, defaultOpen = false, onOpenChange, closeLabel = "Close", maxWidth = 640, className, style }: ExpandableCardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange, "ExpandableCard");
  const reduced = useReducedMotion();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [env, setEnv] = useState<{ theme?: string; dir: string }>({ dir: "ltr" });
  const wasOpen = useRef(false);
  useEffect(() => setMounted(true), []);

  const t = reduced ? { duration: 0 } : { type: "spring" as const, ...springs.surface };
  const ids = { card: `${uid}-card`, media: `${uid}-media`, title: `${uid}-title`, sub: `${uid}-sub` };

  // Copy the card's theme and direction to the portal, lock page scroll, move focus in.
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) {
        wasOpen.current = false;
        trigger.current?.focus({ preventScroll: true });
      }
      return;
    }
    wasOpen.current = true;
    const tr = trigger.current;
    if (tr) setEnv({ theme: tr.closest("[data-lk-theme]")?.getAttribute("data-lk-theme") ?? undefined, dir: getComputedStyle(tr).direction });
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    const f = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(f);
      root.style.overflow = prev;
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const list = tabbables(panel.current);
    if (!list.length) return;
    const first = list[0]!;
    const last = list[list.length - 1]!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <motion.button
        ref={trigger}
        type="button"
        layoutId={ids.card}
        transition={t}
        className={cx("lk-xcard", className)}
        style={{ borderRadius: 22, ...style, visibility: open ? "hidden" : undefined }}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {media && (
          <motion.span layoutId={ids.media} transition={t} className="lk-xcard__media" aria-hidden="true" style={{ borderRadius: 16 }}>
            {media}
          </motion.span>
        )}
        <span className="lk-xcard__text">
          <motion.span layoutId={ids.title} transition={t} className="lk-xcard__title">
            {title}
          </motion.span>
          {subtitle && (
            <motion.span layoutId={ids.sub} transition={t} className="lk-xcard__sub">
              {subtitle}
            </motion.span>
          )}
          {preview && <span className="lk-xcard__preview">{preview}</span>}
        </span>
      </motion.button>
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div key="layer" className="lk-xcard-layer" data-lk-theme={env.theme} dir={env.dir} onKeyDown={onKeyDown}>
                <motion.div className="lk-xcard-backdrop" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.25 }} onClick={() => setOpen(false)} />
                <motion.div
                  ref={panel}
                  layoutId={ids.card}
                  transition={t}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={ids.title}
                  tabIndex={-1}
                  className="lk-xcard-panel"
                  style={{ borderRadius: 28, maxWidth }}
                >
                  {media && (
                    <motion.div layoutId={ids.media} transition={t} className="lk-xcard-panel__media" aria-hidden="true" style={{ borderRadius: 20 }}>
                      {media}
                    </motion.div>
                  )}
                  <div className="lk-xcard-panel__head">
                    <div className="lk-xcard-panel__titles">
                      <motion.h2 layoutId={ids.title} transition={t} id={ids.title} className="lk-xcard-panel__title">
                        {title}
                      </motion.h2>
                      {subtitle && (
                        <motion.p layoutId={ids.sub} transition={t} className="lk-xcard-panel__sub">
                          {subtitle}
                        </motion.p>
                      )}
                    </div>
                    <button type="button" className="lk-xcard-panel__close" aria-label={closeLabel} data-autofocus="" onClick={() => setOpen(false)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>
                  <motion.div className="lk-xcard-panel__body" initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: reduced ? 0 : 0.14, duration: reduced ? 0 : 0.35 } }} exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.12 } }}>
                    {children}
                  </motion.div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
