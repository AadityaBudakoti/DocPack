import { useRef, type CSSProperties } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./noise.css";

export interface NoiseOverlayProps {
  /** "subtle" (default) is just enough to take the flatness off gradients; "medium"/"strong" read as film grain. */
  intensity?: Intensity;
  /** Size of one grain tile in px; larger = coarser grain. Default 160. */
  scale?: number;
  /** Let the grain shimmer like film (stepped, 8 fps, transform only). Default false: still grain. */
  animated?: boolean;
  /** Stop the shimmer. Also stops off-screen, in a hidden tab and with Reduce Motion. */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

// Fractal noise rendered once by the browser from an inline SVG; no image download.
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 1.4 -0.2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/**
 * A very light film-grain texture over (or under) content. Pair it with
 * gradients and auroras to avoid banding. Still by default. Hidden in forced
 * colours. Decorative: aria-hidden.
 */
export function NoiseOverlay({ intensity = "subtle", scale = 160, animated = false, paused = false, className, style }: NoiseOverlayProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused: paused || !animated });
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-noise", className)}
      data-animated={(animated && !reduced) || undefined}
      data-paused={!running || undefined}
      style={{ "--lk-noise-a": Math.min(0.3, 0.06 * intensityScale(intensity)), "--lk-noise-size": `${scale}px`, "--lk-noise-img": GRAIN, ...style } as CSSProperties}
    >
      <span className="lk-noise__grain" />
    </div>
  );
}
