import { useMemo, useRef, useState, type CSSProperties, type ElementType } from "react";
import { useReducedMotion } from "../../provider";
import { useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { graphemes } from "../shared";
import "../effects.css";
import "./text-reveal.css";

export interface TextRevealProps {
  /** The text to reveal. Plain text only: screen readers get it once, as written. */
  children: string;
  /** Animate word by word (default) or letter by letter. Letters keep emoji and Indic conjuncts whole. */
  by?: "word" | "letter";
  /** Element to render. Default "p". Use a heading tag for titles. */
  as?: ElementType;
  /** Gap between each word's (or letter's) start, in ms. Default 60 for words, 24 for letters. */
  stagger?: number;
  /** Longest the whole stagger may take, in ms; long text speeds up instead of dragging. Default 1200. */
  maxStagger?: number;
  /** Duration of each piece, in ms. Default 640. */
  duration?: number;
  /** Delay before the first piece, in ms. Default 0. */
  delay?: number;
  /** How far each piece rises, in px. Default 10. */
  y?: number;
  /** Add a soft blur as pieces arrive. Off by default (blur costs more than fade); always off with Reduce Transparency. */
  blur?: boolean;
  /** Play when it scrolls into view only the first time (default) or every time. */
  once?: boolean;
  /** Also play when already on screen at mount. Default true (a heading that's visible on load still arrives). */
  appear?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/**
 * Text whose words or letters rise and fade in, one after another, when it
 * scrolls into view. Screen readers read the sentence once from a hidden copy;
 * the split pieces are aria-hidden. Server rendering, no-JS and Reduce Motion
 * show the plain text.
 */
export function TextReveal({
  children,
  by = "word",
  as: Tag = "p",
  stagger,
  maxStagger = 1200,
  duration = 640,
  delay = 0,
  y = 10,
  blur = false,
  once = true,
  appear = true,
  className,
  style,
  id,
}: TextRevealProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [state, setState] = useState<"static" | "hidden" | "shown">("static");
  const text = typeof children === "string" ? children : String(children ?? "");

  // Words (with the space that follows them) and, per word, its letters.
  const words = useMemo(() => text.split(/(\s+)/).filter((w) => w.length > 0), [text]);
  const units = useMemo(() => {
    let n = 0;
    return words.map((w) => (/^\s+$/.test(w) ? { space: w, parts: [] as { t: string; i: number }[] } : { space: null, parts: by === "letter" ? graphemes(w).map((t) => ({ t, i: n++ })) : [{ t: w, i: n++ }] }));
  }, [words, by]);
  const count = units.reduce((a, u) => a + u.parts.length, 0);
  const step = Math.min(stagger ?? (by === "letter" ? 24 : 60), count > 1 ? maxStagger / (count - 1) : Infinity);

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced || typeof IntersectionObserver === "undefined") {
      setState("static");
      return;
    }
    const r = el.getBoundingClientRect();
    const onScreen = r.top < window.innerHeight && r.bottom > 0;
    if (onScreen && !appear) return;
    setState("hidden");
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setState("shown");
          if (once) io.disconnect();
        } else if (!once) setState("hidden");
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, once, appear, text]);

  return (
    <Tag
      ref={ref}
      id={id}
      className={cx("lk-text-reveal", className)}
      data-state={state}
      data-blur={blur || undefined}
      style={{ "--lk-tr-step": `${step}ms`, "--lk-tr-dur": `${duration}ms`, "--lk-tr-delay": `${delay}ms`, "--lk-tr-y": `${y}px`, ...style } as CSSProperties}
    >
      <span className="lk-sr-only">{text}</span>
      <span aria-hidden="true">
        {units.map((u, k) =>
          u.space !== null ? (
            <span key={k}>{u.space}</span>
          ) : (
            <span key={k} className="lk-text-reveal__word">
              {u.parts.map((p) => (
                <span key={p.i} className="lk-text-reveal__unit" style={{ "--i": p.i } as CSSProperties}>
                  {p.t}
                </span>
              ))}
            </span>
          ),
        )}
      </span>
    </Tag>
  );
}
