import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "../effects.css";
import "./timeline.css";

export interface TimelineItem {
  /** Stable key. */
  id: string;
  /** Date label as shown ("March 2026", "Week 3"). */
  date: ReactNode;
  /** Machine-readable date for <time datetime>, e.g. "2026-03". Optional. */
  dateTime?: string;
  /** Entry title. */
  title: ReactNode;
  /** Entry text or any content. */
  body?: ReactNode;
}

export interface TimelineProps {
  items: TimelineItem[];
  /** Scroll container. Default: the page. Give it `position: relative`. */
  container?: RefObject<HTMLElement | null>;
  /** Heading level for entry titles. Default 3. */
  headingLevel?: 2 | 3 | 4;
  /** Accessible name of the list. */
  "aria-label"?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * A vertical timeline (an ordered list of dated entries) whose line fills in
 * as you scroll, lighting each entry's dot as the fill reaches it. The fill is
 * one scaled element; dots are toggled by attribute, without re-rendering.
 * Reduce Motion: the line is full and every dot is lit.
 */
export function Timeline({ items, container, headingLevel = 3, className, style, ...rest }: TimelineProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, container, offset: ["start 65%", "end 55%"] });
  const fill = useSpring(scrollYProgress, { stiffness: 220, damping: 36, restDelta: 0.001 });
  const H = `h${headingLevel}` as "h3";

  // Light each dot once the fill passes it (positions read from layout, so wrapping text is fine).
  useMotionValueEvent(fill, "change", (p) => {
    const ol = ref.current;
    if (!ol || reduced) return;
    const h = ol.offsetHeight;
    ol.querySelectorAll<HTMLElement>(":scope > .lk-timeline__item").forEach((li) => {
      const at = (li.offsetTop + 14) / h;
      if (p >= at - 0.001) li.setAttribute("data-reached", "");
      else li.removeAttribute("data-reached");
    });
  });

  return (
    <div className={cx("lk-timeline", className)} style={style} data-still={reduced || undefined}>
      <span className="lk-timeline__rail" aria-hidden="true">
        <motion.span className="lk-timeline__fill" style={reduced ? undefined : { scaleY: fill }} />
      </span>
      <ol ref={ref} className="lk-timeline__list" aria-label={rest["aria-label"]}>
      {items.map((it) => (
        <li key={it.id} className="lk-timeline__item" data-reached={reduced || undefined}>
          <span className="lk-timeline__dot" aria-hidden="true" />
          <time className="lk-timeline__date" dateTime={it.dateTime}>
            {it.date}
          </time>
          <H className="lk-timeline__title">{it.title}</H>
          {it.body && <div className="lk-timeline__body">{it.body}</div>}
        </li>
      ))}
      </ol>
    </div>
  );
}
