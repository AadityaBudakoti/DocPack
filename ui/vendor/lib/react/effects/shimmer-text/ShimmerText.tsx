import { useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { inertAttr } from "../inert";
import { useShouldAnimate } from "../shared";
import "../effects.css";
import "./shimmer-text.css";

interface SheenProps {
  /** Text content. Keep it to text and inline formatting: a hidden copy is drawn for the sheen. */
  children: ReactNode;
  /** One sweep of the sheen, in ms (it then rests for half as long). Default 2600. */
  duration?: number;
  /** Stop the sheen. It also stops by itself off-screen and in a hidden tab. */
  paused?: boolean;
  /** Element to render. Default "span" (shown as inline-block). Don't give it padding: the sheen copy must line up with the text. */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

function Sheen({ children, running }: { children: ReactNode; running: boolean }) {
  return (
    <span className="lk-sheen" aria-hidden="true" {...inertAttr()} data-lk-fx-paused={!running || undefined}>
      <span className="lk-sheen__copy" data-lk-fx-paused={!running || undefined}>
        {children}
      </span>
    </span>
  );
}

export type ShimmerTextProps = SheenProps;

/**
 * A soft band of light that sweeps across text: for "Thinking…" and loading
 * labels, or a quiet accent on a heading. The text keeps its normal colour
 * (secondary text, 4.5:1) and the sheen only makes it more contrasty.
 * Motion is transform-only; Reduce Motion shows plain text.
 */
export function ShimmerText({ children, duration = 2600, paused = false, as: Tag = "span", className, style }: ShimmerTextProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  return (
    <Tag ref={ref} className={cx("lk-shimmer", className)} style={{ "--lk-sheen-dur": `${duration * 1.5}ms`, ...style } as CSSProperties}>
      {children}
      {!reduced && <Sheen running={running}>{children}</Sheen>}
    </Tag>
  );
}

export interface GradientTextProps extends Omit<SheenProps, "duration"> {
  /** Gradient colours, start to end. Default blue → purple → pink (each 4.5:1 on the page in light and dark). */
  colors?: string[];
  /** Gradient angle in degrees. Default 100. */
  angle?: number;
  /** Add the sweeping sheen on top. Default false (a static gradient costs nothing). */
  shimmer?: boolean;
  /** One sweep of the sheen, in ms, when `shimmer` is on. Default 3200. */
  duration?: number;
}

/**
 * Text filled with a gradient, for display headings. Static by default; set
 * `shimmer` for a slow sheen. Pick colours that each reach 3:1 (large text) or
 * 4.5:1 against the page. Forced colours show plain text.
 */
export function GradientText({ children, colors, angle = 100, shimmer = false, duration = 3200, paused = false, as: Tag = "span", className, style }: GradientTextProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused: paused || !shimmer });
  const stops = (colors?.length ? colors : ["var(--lk-blue)", "var(--lk-purple)", "var(--lk-pink)"]).join(", ");
  return (
    <Tag
      ref={ref}
      className={cx("lk-gradient-text", shimmer && "lk-shimmer", className)}
      style={{ "--lk-grad": `linear-gradient(${angle}deg, ${stops})`, "--lk-sheen-dur": `${duration * 1.5}ms`, ...style } as CSSProperties}
    >
      {children}
      {shimmer && !reduced && <Sheen running={running}>{children}</Sheen>}
    </Tag>
  );
}
