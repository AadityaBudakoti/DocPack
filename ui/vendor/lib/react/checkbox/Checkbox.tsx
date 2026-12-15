import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { motion } from "motion/react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { useControllableState, useFormReset } from "../hooks";
import { cx } from "../utils";
import "./checkbox.css";

export interface CheckboxProps
  extends Omit<ComponentPropsWithoutRef<"input">, "type" | "checked" | "defaultChecked" | "children" | "size"> {
  /** Whether it is on (controlled). */
  checked?: boolean;
  /** Initial checked state when uncontrolled. */
  defaultChecked?: boolean;
  /** Called with the new checked state. */
  onCheckedChange?: (checked: boolean) => void;
  /** Shows a dash: "some but not all" (e.g. a select-all box). Clicking it checks everything. */
  indeterminate?: boolean;
  /** Visible label. */
  children?: ReactNode;
  /** Secondary line under the label. */
  description?: ReactNode;
  /** Colour when checked. Default "blue". */
  tone?: Tone;
}

/**
 * A real <input type="checkbox"> underneath, so forms, labels, validation
 * (`required`) and browser autofill all work natively. Only the visuals are custom.
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { checked: checkedProp, defaultChecked = false, onCheckedChange, indeterminate = false, children, description, tone, disabled, className, onChange, ...rest },
  forwardedRef,
) {
  const [checked, setChecked] = useControllableState(checkedProp, defaultChecked, onCheckedChange, "Checkbox");
  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement | null>(null);
  useFormReset(inputRef, () => setChecked(defaultChecked));

  // `indeterminate` only exists as a DOM property, never as an attribute.
  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate, checked]);

  const state = indeterminate ? "mixed" : checked ? "on" : "off";
  const draw = reduced ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 32 };

  return (
    <label className={cx("lk-check", className)} data-disabled={disabled || undefined} data-tone={tone}>
      <input
        ref={(node) => {
          inputRef.current = node;
          if (typeof forwardedRef === "function") forwardedRef(node);
          else if (forwardedRef) forwardedRef.current = node;
        }}
        type="checkbox"
        className="lk-check__input"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange?.(e);
          setChecked(e.target.checked);
        }}
        {...rest}
      />
      <span className="lk-check__box" data-state={state} aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <motion.path d="M5.2 10.4 8.6 13.6 14.8 6.6" initial={false} animate={{ pathLength: state === "on" ? 1 : 0, opacity: state === "on" ? 1 : 0 }} transition={draw} />
          <motion.path d="M5.5 10h9" initial={false} animate={{ pathLength: state === "mixed" ? 1 : 0, opacity: state === "mixed" ? 1 : 0 }} transition={draw} />
        </svg>
      </span>
      {(children != null || description != null) && (
        <span className="lk-check__text">
          {children != null && <span className="lk-check__label">{children}</span>}
          {description != null && <span className="lk-check__desc">{description}</span>}
        </span>
      )}
    </label>
  );
});
