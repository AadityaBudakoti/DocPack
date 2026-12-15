import { useRef, type CSSProperties } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./border-beam.css";

export interface BorderBeamProps {
  /** "beam" (default): one short light chasing around the edge. "glow": two soft, wide lights opposite each other. */
  variant?: "beam" | "glow";
  /** One lap, in ms. Default 7000. */
  duration?: number;
  /** Start of the beam's colour. Default: the accent colour. */
  color?: string;
  /** End (tail) of the beam's colour. Default: purple. */
  colorTo?: string;
  /** Border thickness in px. Default 1.5. */
  width?: number;
  /** Go anticlockwise. Default false. */
  reverse?: boolean;
  /** "subtle" (default), "medium" or "strong". */
  intensity?: Intensity;
  /** Stop. Also stops off-screen, in a hidden tab, and with Reduce Motion (a still gradient border remains). */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * A light that travels around a card's border. Put it inside any element with
 * `position: relative` and a border radius; it inherits the radius. A rotating
 * conic gradient seen through a static border-shaped mask, so the animation is
 * a single transform. Decorative: aria-hidden.
 */
export function BorderBeam({ variant = "beam", duration = 7000, color, colorTo, width = 1.5, reverse = false, intensity = "subtle", paused = false, className, style }: BorderBeamProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cx("lk-beam", className)}
      data-variant={variant}
      data-paused={!running || undefined}
      data-still={reduced || undefined}
      data-reverse={reverse || undefined}
      style={{ "--lk-beam-w": `${width}px`, "--lk-beam-dur": `${duration}ms`, "--lk-beam-from": color, "--lk-beam-to": colorTo, "--lk-beam-op": Math.min(1, 0.85 * intensityScale(intensity) ** 0.5), ...style } as CSSProperties}
    >
      <span className="lk-beam__spin" />
    </span>
  );
}
