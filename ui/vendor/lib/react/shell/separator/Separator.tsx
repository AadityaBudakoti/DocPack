import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../../utils";
import "./separator.css";

export interface SeparatorProps extends HTMLAttributes<HTMLDivElement> {
  /** Direction of the line. Vertical separators stretch to the height of a flex row. */
  orientation?: "horizontal" | "vertical";
  /**
   * true (default): purely visual, hidden from screen readers.
   * false: announced as a separator between two groups of content.
   */
  decorative?: boolean;
  /** Optional text in the middle of a horizontal line ("or", "Today"). */
  label?: ReactNode;
  /** Indent the line from the start edge (px), like iOS list separators that start after the icon. */
  inset?: number;
  className?: string;
}

/** A hairline between groups of content. */
export function Separator({ orientation = "horizontal", decorative = true, label, inset, className, style, ...rest }: SeparatorProps) {
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "separator", "aria-orientation": orientation };
  if (label != null && orientation === "horizontal") {
    return (
      <div className={cx("lk-sep lk-sep--label", className)} data-orientation={orientation} style={style} {...rest}>
        <span className="lk-sep__line" aria-hidden="true" />
        <span className="lk-sep__label">{label}</span>
        <span className="lk-sep__line" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div
      className={cx("lk-sep", className)}
      data-orientation={orientation}
      style={inset ? { marginInlineStart: inset, ...style } : style}
      {...a11y}
      {...rest}
    />
  );
}
