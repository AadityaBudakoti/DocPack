import type { CSSProperties, HTMLAttributes } from "react";
import { cx } from "../../utils";
import type { Size } from "../internal";
import "./spinner.css";

export interface SpinnerProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** sm: 16px, md: 22px (default), lg: 34px. */
  size?: Size;
  /** What is loading. Read by screen readers; shown next to the spinner with `showLabel`. */
  label?: string;
  /** Show the label as visible text after the spinner. */
  showLabel?: boolean;
  /** Hide from screen readers when something else already says it's busy (a button with aria-busy, a region with a status). */
  decorative?: boolean;
  /** Spoke colour. Default: secondary text colour (like iOS). */
  color?: string;
  className?: string;
}

/**
 * iOS-style activity indicator: 8 spokes fading in turn. Only opacity changes (no movement),
 * so it keeps running with Reduce Motion, where a frozen spinner would look like a hang.
 */
export function Spinner({ size = "md", label = "Loading", showLabel = false, decorative = false, color, className, style, ...rest }: SpinnerProps) {
  return (
    <span
      className={cx("lk-spinner", className)}
      data-size={size}
      role={decorative ? undefined : "status"}
      aria-hidden={decorative || undefined}
      style={color ? ({ ...style, "--lk-spinner-color": color } as CSSProperties) : style}
      {...rest}
    >
      <svg className="lk-spinner__svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x="11" y="2" width="2.2" height="6" rx="1.1" transform={`rotate(${i * 45} 12 12)`} style={{ animationDelay: `${-(8 - i) * 0.1}s` }} />
        ))}
      </svg>
      {!decorative && <span className={showLabel ? "lk-spinner__label" : "lk-sr-only"}>{label}</span>}
    </span>
  );
}
