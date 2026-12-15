import { useId, useRef, type ReactNode } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { FieldMessages } from "../field/Field";
import { Icons } from "../shared/icons";
import { joinIds } from "../shared/text";
import "../field/field.css";
import "./radio-group.css";

export interface RadioOption<V extends string = string> {
  value: V;
  /** Main text (the radio's accessible name). */
  label: ReactNode;
  /** Second line, read as the radio's description. */
  description?: ReactNode;
  /** Icon before the text (cards variant). */
  icon?: ReactNode;
  /** Text at the end, e.g. a price “₹499”. Read as part of the description. */
  aside?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps<V extends string = string> {
  options: RadioOption<V>[];
  /** Chosen value (controlled). */
  value?: V | null;
  defaultValue?: V | null;
  onValueChange?: (value: V) => void;
  /** Group label, rendered as the <legend>. */
  label: ReactNode;
  /** Hide the legend visually (still announced). */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Error message under the group; marks it invalid. */
  error?: ReactNode;
  invalid?: boolean;
  /** Form field name. Generated when omitted (radios need one to work as a group). */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  /** "list": iOS-style rows. "cards": bordered tiles with title, description, icon and price. */
  variant?: "list" | "cards";
  orientation?: "vertical" | "horizontal";
  size?: "sm" | "md" | "lg";
  /** id of the group (ErrorSummary links focus the chosen or first radio). */
  id?: string;
  className?: string;
}

/**
 * One choice from a few visible options. Native radios underneath, so arrow keys,
 * Tab (one stop), form submission, `required` and reset all behave natively.
 */
export function RadioGroup<V extends string = string>({ options, value: valueProp, defaultValue = null, onValueChange, label, hideLabel, hint, error, invalid, name, required, disabled, variant = "list", orientation = "vertical", size = "md", id, className }: RadioGroupProps<V>) {
  const [value, setValue] = useControllableState<V | null>(valueProp, defaultValue, (v) => v != null && onValueChange?.(v), "RadioGroup");
  const auto = useId();
  const groupName = name ?? `${auto}-radio`;
  const hasError = error != null && error !== false && error !== "";
  const hintId = hint ? `${auto}-hint` : undefined;
  const errorId = hasError ? `${auto}-err` : undefined;
  const isInvalid = hasError || !!invalid;
  const ref = useRef<HTMLFieldSetElement>(null);
  const reduced = useReducedMotion();
  useFormReset(ref, () => setValue(defaultValue));

  return (
    <fieldset
      ref={ref}
      id={id}
      role="radiogroup"
      className={cx("lk-fieldset lk-radios", className)}
      aria-describedby={joinIds(errorId, hintId)}
      aria-invalid={isInvalid || undefined}
      aria-errormessage={isInvalid ? errorId : undefined}
      aria-required={required || undefined}
      disabled={disabled}
      data-variant={variant}
      data-still={reduced || undefined}
    >
      <legend className={hideLabel ? "lk-sr-only" : undefined}>{label}</legend>
      <div className="lk-radios__list" data-orientation={orientation} data-size={size}>
        {options.map((o, i) => {
          const base = `${auto}-${i}`;
          const checked = value === o.value;
          return (
            <label key={o.value} className="lk-radio" data-checked={checked || undefined} data-disabled={o.disabled || disabled || undefined} data-invalid={isInvalid || undefined}>
              <input
                type="radio"
                className="lk-radio__input"
                name={groupName}
                value={o.value}
                checked={checked}
                disabled={o.disabled}
                required={required}
                aria-labelledby={`${base}-l`}
                aria-describedby={joinIds(o.description != null && `${base}-d`, o.aside != null && `${base}-a`)}
                onChange={() => setValue(o.value)}
              />
              <span className="lk-radio__mark" aria-hidden="true">
                {variant === "cards" ? Icons.check : null}
              </span>
              {o.icon && <span className="lk-radio__icon" aria-hidden="true">{o.icon}</span>}
              <span className="lk-radio__text">
                <span id={`${base}-l`} className="lk-radio__label">{o.label}</span>
                {o.description != null && <span id={`${base}-d`} className="lk-radio__desc">{o.description}</span>}
              </span>
              {o.aside != null && <span id={`${base}-a`} className="lk-radio__aside">{o.aside}</span>}
            </label>
          );
        })}
      </div>
      <FieldMessages hint={hint} hintId={hintId} error={error} errorId={errorId} />
    </fieldset>
  );
}
