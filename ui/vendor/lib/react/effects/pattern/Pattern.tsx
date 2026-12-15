import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./pattern.css";

interface PatternBaseProps {
  /** Cell size in px. Default 32 (grid) or 20 (dots). */
  size?: number;
  /** Fade the pattern out toward the edges: "radial" (default, a soft spotlight), "top", "bottom" or "none". */
  fade?: "radial" | "top" | "bottom" | "none";
  /** "subtle" (default) is barely there; "medium" and "strong" are more visible. */
  intensity?: Intensity;
  /** Pattern colour. Default: the text colour at low opacity. */
  color?: string;
  className?: string;
  style?: CSSProperties;
}

export interface GridPatternProps extends PatternBaseProps {
  /** How many squares glow softly at a time; they slowly move to new cells. Default 0 (none). */
  highlights?: number;
  /** Time between one highlighted square moving, in ms. Default 1600. */
  interval?: number;
  /** Stop highlights moving. They also stop off-screen, in a hidden tab and with Reduce Motion. */
  paused?: boolean;
  /** Dashed lines instead of solid. Default false. */
  dashed?: boolean;
}

export type DotPatternProps = PatternBaseProps;

const maskOf = (fade: PatternBaseProps["fade"]) =>
  fade === "none" ? undefined : fade === "top" ? "linear-gradient(to bottom, transparent, #000 70%)" : fade === "bottom" ? "linear-gradient(to top, transparent, #000 70%)" : "radial-gradient(ellipse 70% 70% at 50% 45%, #000 20%, transparent 75%)";

/** A quiet SVG line grid behind content, with optional softly glowing squares. Decorative: aria-hidden. */
export function GridPattern({ size = 32, fade = "radial", intensity = "subtle", color, highlights = 0, interval = 1600, paused = false, dashed = false, className, style }: GridPatternProps) {
  const id = "lkgp" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const [box, setBox] = useState<{ cols: number; rows: number } | null>(null);
  const [cells, setCells] = useState<{ x: number; y: number; k: number }[]>([]);
  const mask = maskOf(fade);

  // Highlights only exist after mount (random cells would differ between server and client).
  useEffect(() => {
    const el = ref.current;
    if (!el || !highlights) return;
    const read = () => setBox({ cols: Math.ceil(el.clientWidth / size), rows: Math.ceil(el.clientHeight / size) });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [highlights, size]);

  // Favour cells near the middle: that's where the fade leaves the grid visible.
  const pick = (b: { cols: number; rows: number }, k: number) => {
    const r = () => (Math.random() + Math.random()) / 2;
    return { x: Math.floor(r() * b.cols), y: Math.floor(r() * b.rows), k };
  };
  useEffect(() => {
    if (!box || !highlights) return;
    setCells(Array.from({ length: highlights }, (_, k) => pick(box, k)));
  }, [box, highlights]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running || !box || !highlights) return;
    let k = highlights;
    const t = setInterval(() => {
      // Replace the oldest cell: by then its own fade-out has finished.
      setCells((cs) => [...cs.slice(1), pick(box, k++)]);
    }, interval);
    return () => clearInterval(t);
  }, [running, box, highlights, interval]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = intensityScale(intensity);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-pattern", className)}
      data-paused={!running || undefined}
      style={{ "--lk-pattern-a": Math.min(1, 0.1 * k), "--lk-pattern-color": color, "--lk-cell-life": `${interval * Math.max(1, highlights)}ms`, WebkitMaskImage: mask, maskImage: mask, ...style } as CSSProperties}
    >
      <svg width="100%" height="100%">
        <defs>
          <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
            <path d={`M${size} 0.5H0.5V${size}`} fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray={dashed ? "3 3" : undefined} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} className="lk-pattern__lines" />
        {!reduced &&
          cells.map((c) => (
            <rect key={c.k} className="lk-pattern__cell" x={c.x * size + 1} y={c.y * size + 1} width={size - 1} height={size - 1} />
          ))}
      </svg>
    </div>
  );
}

/** A quiet SVG dot grid behind content. Decorative: aria-hidden. Static, so it costs nothing after the first paint. */
export function DotPattern({ size = 20, fade = "radial", intensity = "subtle", color, className, style }: DotPatternProps) {
  const id = "lkdp" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const mask = maskOf(fade);
  const k = intensityScale(intensity);
  return (
    <div
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-pattern", className)}
      style={{ "--lk-pattern-a": Math.min(1, 0.2 * k), "--lk-pattern-color": color, WebkitMaskImage: mask, maskImage: mask, ...style } as CSSProperties}
    >
      <svg width="100%" height="100%">
        <defs>
          <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
            <circle cx={size / 2} cy={size / 2} r={Math.max(0.8, size / 18)} fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} className="lk-pattern__lines" />
      </svg>
    </div>
  );
}
