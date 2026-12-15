import { forwardRef, useId, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { useControllableState, useFormReset } from "../hooks";
import { cx } from "../utils";
import "./switch.css";

export interface SwitchProps
  extends Omit<ComponentPropsWithoutRef<"button">, "value" | "defaultValue" | "onChange" | "children"> {
  /** Whether it is on (controlled). */
  checked?: boolean;
  /** Initial checked state when uncontrolled. */
  defaultChecked?: boolean;
  /** Called with the new checked state. */
  onCheckedChange?: (checked: boolean) => void;
  /** Visible label. If omitted, pass aria-label. */
  children?: ReactNode;
  /** Submitted with the form when on (like a checkbox). */
  name?: string;
  /** Value submitted with a form while on. */
  value?: string;
  /** Colour of the track when on. Default "green". */
  tone?: Tone;
}

/**
 * On/off switch for settings that apply immediately.
 * (Use Checkbox for choices that are submitted later with a form.)
 */
export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(function Switch(
  { checked: checkedProp, defaultChecked = false, onCheckedChange, children, name, value = "on", tone = "green", disabled, id, className, onClick, ...rest },
  ref,
) {
  const [checked, setChecked] = useControllableState(checkedProp, defaultChecked, onCheckedChange, "Switch");
  const reduced = useReducedMotion();
  const autoId = useId();
  const switchId = id ?? autoId;
  const rootRef = useRef<HTMLSpanElement>(null);
  useFormReset(rootRef, () => setChecked(defaultChecked));

  return (
    <span ref={rootRef} className={cx("lk-switch", className)} data-disabled={disabled || undefined}>
      <button
        ref={ref}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        data-tone={tone}
        data-checked={checked || undefined}
        className="lk-switch__track lk-focusable"
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented) setChecked(!checked);
        }}
        {...rest}
      >
        {/* layout animation: works in RTL for free, since the thumb just changes flex alignment */}
        <motion.span
          layout
          className="lk-switch__thumb"
          transition={reduced ? { duration: 0 } : { type: "spring", ...springs.glide }}
        />
      </button>
      {children != null && (
        <label htmlFor={switchId} className="lk-switch__label">
          {children}
        </label>
      )}
      {name && checked && <input type="hidden" name={name} value={value} />}
    </span>
  );
});
