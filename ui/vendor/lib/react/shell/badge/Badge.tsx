import type { HTMLAttributes, ReactNode } from "react";
import type { Tone } from "@aadi-ui/core";
import { cx } from "../../utils";
import type { Size } from "../internal";
import "./badge.css";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** Colour family. Default gray (neutral). */
  tone?: Tone;
  /** tinted: soft background (default). filled: solid, for counts that must stand out. outline: hairline border only. */
  variant?: "tinted" | "filled" | "outline";
  /** Shows a small status dot before the text. With no children it renders the dot alone (give it `aria-label`). */
  dot?: boolean;
  /** sm: 18px, md: 22px (default), lg: 26px. */
  size?: Size;
  /** Visible content. Keep it short: badges never wrap; long text is truncated with an ellipsis. */
  children?: ReactNode;
  className?: string;
}

/**
 * Small status label ("Active", "Draft", "3"). Text is real text, so it is read in place;
 * the dot and the colour are decoration and never the only way the status is told.
 */
export function Badge({ tone = "gray", variant = "tinted", dot = false, size = "md", children, className, ...rest }: BadgeProps) {
  const dotOnly = dot && (children === undefined || children === null || children === false);
  return (
    <span
      className={cx("lk-badge", dotOnly && "lk-badge--dot-only", className)}
      data-tone={tone}
      data-variant={variant}
      data-size={size}
      role={dotOnly && rest["aria-label"] ? "img" : undefined}
      {...rest}
    >
      {dot && <span className="lk-badge__dot" aria-hidden="true" />}
      {!dotOnly && <span className="lk-badge__text">{children}</span>}
    </span>
  );
}
