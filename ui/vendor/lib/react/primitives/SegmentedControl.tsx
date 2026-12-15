import { useId, type ReactNode } from "react";
import { ToggleGroup } from "radix-ui";
import { motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./segmented.css";

export interface SegmentedControlProps<T extends string> {
  /** Value of the selected segment (controlled). */
  value: T;
  /** Called with the new value. */
  onValueChange: (v: T) => void;
  /** Segments: value, label, optional icon, disabled. */
  options: Array<{ value: T; label: string; icon?: ReactNode; disabled?: boolean }>;
  /** Accessible name, for when there is no visible label. */
  "aria-label": string;
  /** Show only icons (labels become accessible names). */
  iconOnly?: boolean;
  /** Height. Default "md". */
  size?: "sm" | "md";
  /** Stretch to fill the row. */
  block?: boolean;
  /** Extra class on the root element. */
  className?: string;
}

/**
 * Pick one of a few options (alignment, view mode). Unlike Tabs it controls a value,
 * not panels. A selection can never be cleared by clicking it again.
 */
export function SegmentedControl<T extends string>({ value, onValueChange, options, iconOnly, size = "md", block, className, ...rest }: SegmentedControlProps<T>) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onValueChange(v as T)}
      aria-label={rest["aria-label"]}
      className={cx("lk-seg", block && "lk-seg--block", className)}
      data-size={size}
      loop
    >
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value} disabled={o.disabled} aria-label={iconOnly ? o.label : undefined} className="lk-seg__item" title={iconOnly ? o.label : undefined}>
          {o.value === value && (
            <motion.span
              layoutId={`${id}-thumb`}
              className="lk-seg__thumb"
              transition={reduced ? { duration: 0 } : { type: "spring", ...springs.glide }}
              aria-hidden="true"
            />
          )}
          <span className="lk-seg__content">
            {o.icon}
            {!iconOnly && <span>{o.label}</span>}
          </span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
