import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "../effects.css";
import "./sticky-scroll.css";

export interface StickyScrollItem {
  /** Stable key. */
  id: string;
  /** Section heading. */
  title: ReactNode;
  /** Section text. */
  body: ReactNode;
  /** What the sticky panel shows while this section is being read. Give images their alt text here. */
  media: ReactNode;
}

export interface StickyScrollRevealProps {
  items: StickyScrollItem[];
  /** Scroll container the sections move through. Default: the page. */
  container?: RefObject<HTMLElement | null>;
  /** Heading level for section titles. Default 3. */
  headingLevel?: 2 | 3 | 4;
  /** Distance of the sticky panel from the top of the scroll area, in px. Default 24. */
  top?: number;
  /** Called when a different section becomes the one being read. */
  onActiveChange?: (id: string) => void;
  className?: string;
  style?: CSSProperties;
}

/**
 * Text sections scroll by on one side while a sticky panel on the other
 * cross-fades to the media for the section being read (the one crossing the
 * middle of the view). Below ~640 px of width each section shows its own
 * media inline instead. Only one copy of each media is ever visible to
 * assistive tech. Reduce Motion: the panel swaps without fading.
 */
export function StickyScrollReveal({ items, container, headingLevel = 3, top = 24, onActiveChange, className, style }: StickyScrollRevealProps) {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(items[0]?.id ?? "");
  const H = `h${headingLevel}` as "h3";
  const cb = useRef(onActiveChange);
  cb.current = onActiveChange;

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const sections = Array.from(el.querySelectorAll<HTMLElement>("[data-sticky-id]"));
    // A thin band across the middle of the scroll area: whichever section crosses it is "being read".
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const id = hit?.target.getAttribute("data-sticky-id");
        if (id) setActive(id);
      },
      { root: container?.current ?? null, rootMargin: "-45% 0px -45% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [items.length, container]);

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    cb.current?.(active);
  }, [active]);

  const cur = items.find((i) => i.id === active) ?? items[0];
  return (
    <div className={cx("lk-sticky-wrap", className)} style={{ "--lk-sticky-top": `${top}px`, ...style } as CSSProperties}>
    <div ref={root} className="lk-sticky">
      <div className="lk-sticky__text">
        {items.map((it) => (
          <section key={it.id} className="lk-sticky__section" data-sticky-id={it.id} data-active={it.id === active || undefined}>
            <div className="lk-sticky__inline-media">{it.media}</div>
            <H className="lk-sticky__title">{it.title}</H>
            <div className="lk-sticky__body">{it.body}</div>
          </section>
        ))}
      </div>
      <div className="lk-sticky__panel-wrap">
        <div className="lk-sticky__panel">
          <AnimatePresence initial={false} mode="popLayout">
            {cur && (
              <motion.div
                key={cur.id}
                className="lk-sticky__media"
                initial={reduced ? false : { opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 1.01 }}
                transition={{ duration: reduced ? 0 : 0.45, ease: [0.2, 0.8, 0.2, 1] }}
              >
                {cur.media}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
    </div>
  );
}
