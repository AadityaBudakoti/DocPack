import { useRef, type CSSProperties } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./aurora.css";

export interface AuroraBackgroundProps {
  /** Up to four colours for the soft blobs. Default: the kit's blue, purple, pink and teal. */
  colors?: string[];
  /** "subtle" (default) is a faint wash; "medium" and "strong" are more saturated. */
  intensity?: Intensity;
  /** Multiplies how fast the blobs drift; 1 is a slow ~40 s cycle. Default 1. */
  speed?: number;
  /** Stop drifting. It also stops by itself off-screen, in a hidden tab and with Reduce Motion. */
  paused?: boolean;
  /** Wash of the page colour over the middle so text on top keeps 4.5:1. Default "soft". */
  scrim?: "none" | "soft" | "strong";
  className?: string;
  style?: CSSProperties;
}

/**
 * Soft colour blobs that drift slowly behind content, like light through
 * frosted glass. CSS only (transform animations on pre-drawn gradients, no
 * filters). Place it as the first child of a `position: relative` container
 * (or add the `lk-fx-host` class to the container). Decorative: aria-hidden.
 */
export function AuroraBackground({ colors, intensity = "subtle", speed = 1, paused = false, scrim = "soft", className, style }: AuroraBackgroundProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const c = colors?.length ? colors : ["var(--lk-blue)", "var(--lk-purple)", "var(--lk-pink)", "var(--lk-teal)"];
  const k = intensityScale(intensity);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-aurora", className)}
      data-paused={!running || undefined}
      data-still={reduced || undefined}
      style={{ "--lk-aurora-a": Math.min(0.9, 0.26 * k), "--lk-aurora-speed": 1 / Math.max(0.1, speed), ...style } as CSSProperties}
    >
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="lk-aurora__blob" style={{ "--c": c[i % c.length] } as CSSProperties} />
      ))}
      {scrim !== "none" && <span className="lk-fx-scrim" data-scrim={scrim} />}
    </div>
  );
}
