import { useEffect, useMemo, useRef, useState, type CSSProperties, type ElementType } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { graphemes, useShouldAnimate } from "../shared";
import "../effects.css";
import "./typewriter.css";

export interface TypewriterProps {
  /** Phrases to type, in order. One phrase types once and stays (unless `loop` and more than one). */
  words: string[];
  /** Time per character while typing, in ms. Default 70 (a calm pace). */
  typeSpeed?: number;
  /** Time per character while deleting, in ms. Default 35. */
  deleteSpeed?: number;
  /** How long a finished phrase stays before it's deleted, in ms. Default 1800. */
  hold?: number;
  /** Start again from the first phrase after the last. Default true. */
  loop?: boolean;
  /** Show a blinking caret. Default true. */
  caret?: boolean;
  /** Stop typing where it is. Typing also stops by itself off-screen and in a hidden tab. */
  paused?: boolean;
  /**
   * What screen readers hear, once. Default: every phrase, joined with commas.
   * The animated letters are hidden from assistive tech so nothing is read per keystroke.
   */
  label?: string;
  /** Element to render. Default "span" (fits inside a sentence). */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/**
 * Types a phrase, holds it, deletes it and types the next, with a caret.
 * Pauses off-screen and in hidden tabs. Reduce Motion shows the first phrase,
 * complete and still.
 */
export function Typewriter({
  words,
  typeSpeed = 70,
  deleteSpeed = 35,
  hold = 1800,
  loop = true,
  caret = true,
  paused = false,
  label,
  as: Tag = "span",
  className,
  style,
}: TypewriterProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const list = useMemo(() => (words.length ? words : [""]).map((w) => graphemes(w)), [words]);
  // Server and first paint show the first phrase complete: readable before JS, and no layout jump.
  const [pos, setPos] = useState({ i: 0, n: list[0]!.length, del: false, started: false });

  useEffect(() => {
    if (!running) return;
    const cur = list[pos.i % list.length]!;
    const multiple = list.length > 1;
    let wait: number;
    let next: typeof pos;
    if (!pos.started) {
      // First run: clear and type from the start.
      next = { i: 0, n: 0, del: false, started: true };
      wait = 400;
    } else if (!pos.del && pos.n < cur.length) {
      next = { ...pos, n: pos.n + 1 };
      // Slightly uneven keystrokes read as typing; a pause after punctuation reads as thought.
      const ch = cur[pos.n] ?? "";
      wait = typeSpeed * (0.75 + ((pos.n * 37) % 10) / 20) + (/[,.!?;:]/.test(ch) ? typeSpeed * 3 : 0);
    } else if (!pos.del) {
      if (!multiple && !loop) return;
      if (!loop && pos.i === list.length - 1) return;
      next = { ...pos, del: true };
      wait = hold;
    } else if (pos.n > 0) {
      next = { ...pos, n: pos.n - 1 };
      wait = deleteSpeed;
    } else {
      next = { i: (pos.i + 1) % list.length, n: 0, del: false, started: true };
      wait = typeSpeed * 4;
    }
    const t = setTimeout(() => setPos(next), wait);
    return () => clearTimeout(t);
  }, [running, pos, list, typeSpeed, deleteSpeed, hold, loop]);

  const shown = reduced ? list[0]!.join("") : list[pos.i % list.length]!.slice(0, pos.n).join("");
  const spoken = label ?? words.join(", ");

  return (
    <Tag ref={ref} className={cx("lk-typewriter", className)} style={style} data-typing={running && pos.started ? (pos.del ? "deleting" : "typing") : undefined}>
      <span className="lk-sr-only">{spoken}</span>
      <span aria-hidden="true" className="lk-typewriter__text">
        {shown}
        {/* Zero-width space keeps the line height while empty. */}
        {"​"}
      </span>
      {caret && <span aria-hidden="true" className="lk-typewriter__caret" data-lk-fx-paused={!running || undefined} data-still={reduced || undefined} />}
    </Tag>
  );
}
