import { useRef, type CSSProperties, type ElementType, type ReactNode, type RefObject } from "react";
import { motion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, type Intensity } from "../shared";
import "../effects.css";
import "./scroll.css";

// motion.create makes a new component type: cache one per tag so nothing remounts.
const motionTags = new Map<ElementType, ReturnType<typeof motion.create>>();
const motionTag = (as: ElementType) => {
  let M = motionTags.get(as);
  if (!M) {
    M = motion.create(as as "div");
    motionTags.set(as, M);
  }
  return M as typeof motion.div;
};

/* ------------------------------------------------------------------ ScrollProgress */

export interface ScrollProgressProps {
  /** Scroll container to follow. Default: the page. Give the container `position: relative`. */
  container?: RefObject<HTMLElement | null>;
  /** How it's placed: "fixed" to the top of the window (default for the page), "sticky" to the top of its container (default with `container`), or "static". */
  position?: "fixed" | "sticky" | "static";
  /** Bar thickness in px. Default 3. */
  height?: number;
  /** Bar colour. Default: the accent colour. */
  color?: string;
  /** Ease the bar after the scroll (soft). Default true; off with Reduce Motion. */
  smooth?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * A thin reading-progress bar for the page or a scroll container. Scales with
 * a transform (no layout work), grows from the inline start (right in RTL).
 * Decorative, so hidden from assistive tech; screen readers have their own
 * position cues.
 */
export function ScrollProgress({ container, position, height = 3, color, smooth = true, className, style }: ScrollProgressProps) {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll(container ? { container } : undefined);
  const soft = useSpring(scrollYProgress, { stiffness: 260, damping: 40, restDelta: 0.001 });
  const pos = position ?? (container ? "sticky" : "fixed");
  return (
    <motion.div
      aria-hidden="true"
      className={cx("lk-scrollbar", className)}
      data-position={pos}
      style={{ height, marginBlockEnd: pos === "sticky" ? -height : undefined, "--lk-sp-color": color, scaleX: smooth && !reduced ? soft : scrollYProgress, ...style } as CSSProperties & { scaleX: MotionValue<number> }}
    />
  );
}

/* ------------------------------------------------------------------ ScrollScale */

export interface ScrollScaleProps {
  children: ReactNode;
  /** Scroll container the element moves through. Default: the page. Give it `position: relative`. */
  container?: RefObject<HTMLElement | null>;
  /** Scale it starts at, growing to 1 as it reaches the middle of the view. Default 0.9. */
  from?: number;
  /** Starting backward tilt in degrees (a screen lying back, rising up). Default 14. 0 for a flat scale. */
  tilt?: number;
  /** How far below it starts, in px. Default 40. */
  y?: number;
  /** "subtle" (default) as above; "medium" and "strong" exaggerate scale, tilt and rise. */
  intensity?: Intensity;
  /** Element to render. Default "div". */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/**
 * Content that rises, straightens and grows to full size as it scrolls into
 * the middle of the view: a device mock or screenshot "arriving". Driven
 * directly by scroll position (transforms only). Reduce Motion: shown flat at
 * full size.
 */
export function ScrollScale({ children, container, from = 0.9, tilt = 14, y = 40, intensity = "subtle", as = "div", className, style }: ScrollScaleProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const k = intensityScale(intensity);
  const { scrollYProgress } = useScroll({ target: ref, container, offset: ["start end", "center center"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1 - (1 - from) * k, 1]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [tilt * k, 0]);
  const ty = useTransform(scrollYProgress, [0, 1], [y * k, 0]);
  const M = motionTag(as);
  return (
    <div className="lk-scrollscale" style={{ perspective: 1200 }}>
      <M ref={ref as RefObject<HTMLDivElement>} className={cx("lk-scrollscale__in", className)} style={reduced ? style : { ...style, scale, rotateX, y: ty }}>
        {children}
      </M>
    </div>
  );
}

/* ------------------------------------------------------------------ Parallax */

export interface ParallaxProps {
  children: ReactNode;
  /** Scroll container. Default: the page. Give it `position: relative`. */
  container?: RefObject<HTMLElement | null>;
  /**
   * How much it drifts relative to the scroll, in px over the time it crosses the view.
   * Positive moves slower than the page (feels further away), negative faster. Default 60.
   */
  offset?: number;
  /** Element to render. Default "div". */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/**
 * Shifts its content gently against the scroll for a sense of depth (layers
 * of a hero, an illustration behind text). Transform only; keep `offset`
 * small. Reduce Motion: no shift.
 */
export function Parallax({ children, container, offset = 60, as = "div", className, style }: ParallaxProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, container, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-offset / 2, offset / 2]);
  const M = motionTag(as);
  return (
    <M ref={ref as RefObject<HTMLDivElement>} className={cx("lk-parallax", className)} style={reduced ? style : { ...style, y }}>
      {children}
    </M>
  );
}
