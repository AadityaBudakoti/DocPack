import { useRef, type CSSProperties } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, seeded, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./beams.css";

export interface BeamsBackgroundProps {
  /** How many guide lines. Default 6. */
  count?: number;
  /** Lines run top-to-bottom ("vertical", default) or along the inline axis ("horizontal"; follows RTL). */
  orientation?: "vertical" | "horizontal";
  /** Beam colour. Default: the accent colour. */
  color?: string;
  /** "subtle" (default), "medium" or "strong". */
  intensity?: Intensity;
  /** Multiplies the beams' speed. 1 = each takes 8–13 s to cross. Default 1. */
  speed?: number;
  /** Stop the beams. They also stop off-screen, in a hidden tab and with Reduce Motion (lines stay). */
  paused?: boolean;
  /** Changes the random-looking layout; same seed renders the same on server and client. Default 1. */
  seed?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Faint guide lines with short pulses of light gliding along them now and
 * then, like data moving through a circuit. Calm: few beams, long gaps.
 * Transform and opacity only. Decorative: aria-hidden.
 */
export function BeamsBackground({ count = 6, orientation = "vertical", color, intensity = "subtle", speed = 1, paused = false, seed = 1, className, style }: BeamsBackgroundProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const k = intensityScale(intensity);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-beams", className)}
      data-orientation={orientation}
      data-paused={!running || undefined}
      data-still={reduced || undefined}
      style={{ "--lk-beam-color": color, "--lk-beam-a": Math.min(1, 0.55 * k), "--lk-beam-line-a": Math.min(0.4, 0.08 * k), ...style } as CSSProperties}
    >
      {Array.from({ length: count }, (_, i) => {
        const r1 = seeded(seed * 31 + i);
        const r2 = seeded(seed * 57 + i * 3);
        const pos = ((i + 0.5) / count) * 100;
        const dur = (8 + r1 * 5) / Math.max(0.1, speed);
        return (
          <span key={i} className="lk-beams__line" style={{ "--p": `${pos}%` } as CSSProperties}>
            <span className="lk-beams__beam" style={{ animationDuration: `${dur}s`, animationDelay: `${-r2 * dur * 2}s`, "--i": Math.round(r1 * 4) } as CSSProperties} />
          </span>
        );
      })}
    </div>
  );
}

export interface MeteorsProps {
  /** How many meteors. Default 6 (calm). */
  count?: number;
  /** Angle of travel in degrees, measured like CSS rotate (0 = toward inline end). Default 145 (down and toward the inline start). RTL mirrors it. */
  angle?: number;
  /** Meteor colour. Default: the text colour. */
  color?: string;
  /** "subtle" (default), "medium" or "strong". */
  intensity?: Intensity;
  /** Multiplies speed. 1 = each takes 6–10 s, with long gaps. Default 1. */
  speed?: number;
  /** Stop. Also stops off-screen, in a hidden tab, and with Reduce Motion (meteors are hidden). */
  paused?: boolean;
  /** Changes the layout; deterministic for server rendering. Default 1. */
  seed?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Thin streaks that glide across now and then with a fading tail. Few and
 * slow by default. Transform and opacity only. Decorative: aria-hidden.
 */
export function Meteors({ count = 6, angle = 145, color, intensity = "subtle", speed = 1, paused = false, seed = 1, className, style }: MeteorsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const k = intensityScale(intensity);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cx("lk-fx-layer", "lk-meteors", className)}
      data-paused={!running || undefined}
      data-still={reduced || undefined}
      style={{ "--lk-meteor-color": color, "--lk-meteor-a": Math.min(1, 0.4 * k), "--a": `${angle}deg`, ...style } as CSSProperties}
    >
      {Array.from({ length: count }, (_, i) => {
        const r1 = seeded(seed * 13 + i * 7);
        const r2 = seeded(seed * 29 + i * 11);
        const r3 = seeded(seed * 41 + i * 5);
        const dur = (6 + r1 * 4) / Math.max(0.1, speed);
        // Each meteor's cycle is mostly rest: it crosses in the first 45%.
        return <span key={i} className="lk-meteors__m" style={{ left: `${15 + r2 * 95}%`, top: `${-10 + r3 * 40}%`, animationDuration: `${dur * 2}s`, animationDelay: `${-r1 * dur * 2}s`, "--i": 1 + Math.round(r3 * 5) } as CSSProperties} />;
      })}
    </div>
  );
}
