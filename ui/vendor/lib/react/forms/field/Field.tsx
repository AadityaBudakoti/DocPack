import { createContext, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { Icons } from "../shared/icons";
import { joinIds } from "../shared/text";
import "./field.css";

export interface FieldContextValue {
  /** id for the control (the label points at it). */
  id: string;
  labelId: string;
  /** ids of the error and hint, ready for aria-describedby. */
  describedBy?: string;
  errorId?: string;
  invalid: boolean;
  required: boolean;
  disabled: boolean;
  /** Controls call this with their text length so the counter can show it. */
  setLength: (n: number) => void;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Internal: lets wrappers (InputGroup) extend the surrounding Field for the control inside. */
export const FieldProvider = FieldContext.Provider;

/** The surrounding Field, if any. Custom controls use it to pick up id, label and messages. */
export function useField(): FieldContextValue | null {
  return useContext(FieldContext);
}

/** Props every control spreads onto its real input. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-errormessage"?: string;
  required?: boolean;
  disabled?: boolean;
}

/**
 * Merges a control's own props with the surrounding Field (own props win).
 * Returns the attributes to put on the real input.
 */
export function useFieldControl(own: { id?: string; "aria-describedby"?: string; invalid?: boolean; required?: boolean; disabled?: boolean }): FieldControlProps & { invalid: boolean } {
  const f = useContext(FieldContext);
  const auto = useId();
  const invalid = own.invalid ?? f?.invalid ?? false;
  const required = own.required ?? f?.required;
  const disabled = own.disabled ?? f?.disabled;
  return {
    id: own.id ?? f?.id ?? auto,
    "aria-describedby": joinIds(own["aria-describedby"], f?.describedBy),
    "aria-invalid": invalid ? true : undefined,
    "aria-errormessage": invalid && f?.errorId ? f.errorId : undefined,
    required: required || undefined,
    disabled: disabled || undefined,
    invalid,
  };
}

export interface FieldProps {
  /** Visible label. Keep it short; put guidance in `hint`. */
  label: ReactNode;
  /** Hide the label visually (still read by screen readers). Use only when the purpose is obvious, e.g. a search box. */
  hideLabel?: boolean;
  /** Help text under the control. Linked with aria-describedby. */
  hint?: ReactNode;
  /** Error message. When set, the control is marked invalid and the message is linked with aria-errormessage. */
  error?: ReactNode;
  /** Marks the control invalid without a message (e.g. the error is in an ErrorSummary). */
  invalid?: boolean;
  /** Passed to the control as `required`. The label shows a subtle asterisk. */
  required?: boolean;
  /** Shows “Optional” after the label instead (for forms where most fields are required). */
  optional?: boolean;
  /** Disables the control and dims the label. */
  disabled?: boolean;
  /** Character limit for the counter (“12/80”). Typing past it is allowed but shown in red, so pasted text is never cut silently. */
  maxLength?: number;
  /** id for the control. Generated when omitted. */
  id?: string;
  /** Something at the end of the label row, e.g. a “Forgot password?” link. */
  labelAction?: ReactNode;
  /** The control. Library inputs pick up the Field automatically; for anything else pass a function and spread its argument onto the input. */
  children: ReactNode | ((control: FieldControlProps) => ReactNode);
  className?: string;
  /** Text for the asterisk on required fields, read by screen readers only when the control itself can't say “required”. Default "required". */
  requiredLabel?: string;
  /** Text after optional labels. Default "Optional". */
  optionalLabel?: string;
}

/**
 * Label + control + hint + error + counter. Works around any control: library inputs
 * read the surrounding Field from context; native ones take the render-prop arguments.
 */
export function Field({ label, hideLabel, hint, error, invalid: invalidProp, required = false, optional, disabled = false, maxLength, id: idProp, labelAction, children, className, optionalLabel = "Optional" }: FieldProps) {
  const auto = useId();
  const id = idProp ?? `${auto}-control`;
  const labelId = `${auto}-label`;
  const hintId = hint ? `${auto}-hint` : undefined;
  const hasError = error != null && error !== false && error !== "";
  const errorId = hasError ? `${auto}-error` : undefined;
  const countId = maxLength ? `${auto}-count` : undefined;
  const invalid = hasError || !!invalidProp;
  const [length, setLength] = useState(0);
  const reduced = useReducedMotion();
  const over = maxLength != null && length > maxLength;

  const value = useMemo<FieldContextValue>(
    () => ({ id, labelId, describedBy: joinIds(errorId, hintId, countId), errorId, invalid: invalid || over, required, disabled, setLength }),
    [id, labelId, errorId, hintId, countId, invalid, over, required, disabled],
  );

  return (
    <FieldContext.Provider value={value}>
      <div className={cx("lk-field", className)} data-invalid={invalid || over || undefined} data-disabled={disabled || undefined} data-still={reduced || undefined}>
        <div className={cx("lk-field__top", hideLabel && "lk-sr-only")}>
          <label id={labelId} htmlFor={id} className="lk-field__label">
            {label}
            {required && !optional && <span className="lk-field__req" aria-hidden="true">*</span>}
            {optional && <span className="lk-field__opt">{optionalLabel}</span>}
          </label>
          {labelAction && <span className="lk-field__action">{labelAction}</span>}
        </div>
        {typeof children === "function" ? children({ id, "aria-describedby": value.describedBy, "aria-invalid": value.invalid ? true : undefined, "aria-errormessage": value.invalid ? errorId : undefined, required: required || undefined, disabled: disabled || undefined }) : children}
        {(hint || hasError || maxLength != null) && (
          <div className="lk-field__foot">
            <div className="lk-field__msgs">
              {hasError && (
                <p id={errorId} className="lk-field__error">
                  <span className="lk-field__erricon">{Icons.alert}</span>
                  <span>{error}</span>
                </p>
              )}
              {hint && (
                <p id={hintId} className="lk-field__hint">
                  {hint}
                </p>
              )}
            </div>
            {maxLength != null && <Counter id={countId!} length={length} max={maxLength} />}
          </div>
        )}
      </div>
    </FieldContext.Provider>
  );
}

/** Visible “12/80” plus a quiet screen-reader update once the limit gets close. */
function Counter({ id, length, max }: { id: string; length: number; max: number }) {
  const left = max - length;
  const near = left <= Math.max(5, Math.round(max * 0.1));
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    if (!near) {
      setSpoken("");
      return;
    }
    const t = setTimeout(() => setSpoken(left >= 0 ? `${left} ${left === 1 ? "character" : "characters"} left` : `${-left} ${left === -1 ? "character" : "characters"} too many`), 700);
    return () => clearTimeout(t);
  }, [left, near]);
  return (
    <>
      <span className="lk-field__count" data-near={near || undefined} data-over={left < 0 || undefined} aria-hidden="true">
        {length.toLocaleString()}/{max.toLocaleString()}
      </span>
      <span id={id} className="lk-sr-only">
        Up to {max} characters.
      </span>
      <span className="lk-sr-only" aria-live="polite">
        {spoken}
      </span>
    </>
  );
}

/** Shared message block for group controls (radio and checkbox groups) that render their own fieldset. */
export function FieldMessages({ hintId, hint, errorId, error }: { hintId?: string; hint?: ReactNode; errorId?: string; error?: ReactNode }) {
  const hasError = error != null && error !== false && error !== "";
  if (!hint && !hasError) return null;
  return (
    <div className="lk-field__msgs">
      {hasError && (
        <p id={errorId} className="lk-field__error">
          <span className="lk-field__erricon">{Icons.alert}</span>
          <span>{error}</span>
        </p>
      )}
      {hint && (
        <p id={hintId} className="lk-field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}
