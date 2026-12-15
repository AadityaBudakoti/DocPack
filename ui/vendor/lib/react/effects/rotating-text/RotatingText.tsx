import { useEffect, useRef, useState, type CSSProperties, type ElementType } from "react";
import { useReducedMotion } from "../../provider";
import { useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { useShouldAnimate } from "../shared";
import "../effects.css";
import "./rotating-text.css";

export interface RotatingTextProps {
  /** Words or short phrases to cycle through, in order. */
  words: string[];
  /** Time each word stays, in ms. Default 2800. */
  interval?: number;
  /** Duration of the roll between words, in ms. Default 520. */
  duration?: number;
  /** Stop on the current word. It also stops by itself off-screen, in a hidden tab, and while hovered. */
  paused?: boolean;
  /**
   * Screen readers: false (default) reads every word once, as a list ("fast, calm, yours"),
   * and stays quiet while it rotates. true announces each new word politely instead
   * (only for content where the current word matters).
   */
  announce?: boolean;
  /** What screen readers hear when `announce` is false. Default: the words joined with commas. */
  label?: string;
  /** Element to render. Default "span". */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/**
 * Swaps one word inside a sentence with a soft vertical roll; the space it
 * takes eases to the new word's width so the sentence doesn't jump.
 * Reduce Motion shows the first word and stops.
 */
export function RotatingText({ words, interval = 2800, duration = 520, paused = false, announce = false, label, as: Tag = "span", className, style }: RotatingTextProps) {
  const ref = useRef<HTMLElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const [hover, setHover] = useState(false);
  const running = useShouldAnimate(ref, { paused: paused || hover || words.length < 2 });
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState<{ i: number; k: number } | null>(null);
  const [widths, setWidths] = useState<number[]>([]);
  const list = words.length ? words : [""];
  const cur = reduced ? 0 : i % list.length;

  // Measure each word once (and again when fonts or size change) so the width can ease between them.
  useIsoLayoutEffect(() => {
    const m = measure.current;
    if (!m) return;
    const read = () => setWidths(Array.from(m.children, (c) => (c as HTMLElement).getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    Array.from(m.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [list.join("\u0000")]);

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => {
      setPrev({ i: i % list.length, k: i });
      setI((x) => x + 1);
    }, interval);
    return () => clearTimeout(t);
  }, [running, i, interval, list.length]);

  // The outgoing word is removed once its roll is done.
  useEffect(() => {
    if (!prev) return;
    const t = setTimeout(() => setPrev(null), duration + 60);
    return () => clearTimeout(t);
  }, [prev, duration]);

  const w = widths[cur];
  return (
    <Tag
      ref={ref}
      className={cx("lk-rotating", className)}
      data-still={reduced || undefined}
      style={{ "--lk-rot-dur": `${duration}ms`, ...style } as CSSProperties}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      {announce ? (
        <span className="lk-sr-only" aria-live="polite" aria-atomic="true">
          {list[cur]}
        </span>
      ) : (
        <span className="lk-sr-only">{label ?? list.join(", ")}</span>
      )}
      <span className="lk-rotating__box" aria-hidden="true" style={w ? { inlineSize: w } : undefined}>
        {prev && !reduced && (
          <span key={`o${prev.k}`} className="lk-rotating__word" data-phase="out">
            {list[prev.i]}
          </span>
        )}
        <span key={`i${reduced ? 0 : i}`} className="lk-rotating__word" data-phase={prev && !reduced ? "in" : "rest"}>
          {list[cur]}
        </span>
      </span>
      <span ref={measure} className="lk-rotating__measure" aria-hidden="true">
        {list.map((x, k) => (
          <span key={k}>{x}</span>
        ))}
      </span>
    </Tag>
  );
}
