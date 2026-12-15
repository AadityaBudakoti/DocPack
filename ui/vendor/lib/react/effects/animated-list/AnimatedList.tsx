import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "../effects.css";
import "./animated-list.css";

export interface AnimatedListProps<T> {
  /** The items, in display order. Add, remove or reorder them and the list animates the change. */
  items: T[];
  /** A stable, unique key per item (never the index). */
  getKey: (item: T) => string;
  /** Draws one item. Rendered inside an <li>. */
  renderItem: (item: T, index: number) => ReactNode;
  /** Where new items usually arrive, so they slide in from that side. Default "start" (top, like notifications). */
  enterFrom?: "start" | "end";
  /**
   * Announce new items to screen readers. Pass a function that returns the sentence for an item
   * (e.g. n => `${n.from}: ${n.text}`); only items added after the first render are announced, politely.
   */
  announce?: (item: T) => string;
  /** Accessible name for the list. */
  "aria-label"?: string;
  /** Gap between items in px. Default 10. */
  gap?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * A list whose items slide and fade in, shrink away when removed and glide to
 * their new places when reordered (motion layout animations, which are
 * transforms). Notifications, activity feeds, queues. Reduce Motion: changes
 * happen instantly.
 */
export function AnimatedList<T>({ items, getKey, renderItem, enterFrom = "start", announce, gap = 10, className, style, ...rest }: AnimatedListProps<T>) {
  const reduced = useReducedMotion();
  const dy = enterFrom === "start" ? -14 : 14;
  const t = reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide };
  const latest = enterFrom === "start" ? items[0] : items[items.length - 1];
  return (
    <>
      <ul className={cx("lk-alist", className)} style={{ "--lk-alist-gap": `${gap}px`, ...style } as CSSProperties} aria-label={rest["aria-label"]}>
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((it, i) => (
            <motion.li
              key={getKey(it)}
              layout={!reduced}
              className="lk-alist__item"
              initial={reduced ? false : { opacity: 0, y: dy, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.94, transition: { duration: 0.2 } }}
              transition={t}
            >
              {renderItem(it, i)}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {announce && (
        <span className="lk-sr-only" role="status" aria-live="polite">
          <Announcer text={latest === undefined ? "" : announce(latest)} />
        </span>
      )}
    </>
  );
}

/** Holds back the first text so only changes after mount are spoken. */
function Announcer({ text }: { text: string }) {
  const first = useRef(true);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaid(text);
  }, [text]);
  return <>{said}</>;
}
