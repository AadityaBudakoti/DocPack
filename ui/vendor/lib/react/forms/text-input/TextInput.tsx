import { forwardRef, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { useField, useFieldControl } from "../field/Field";
import { Icons, Spinner } from "../shared/icons";
import "../shared/control.css";
import "./text-input.css";

export type FieldSize = "sm" | "md" | "lg";

export interface TextInputProps extends Omit<ComponentPropsWithoutRef<"input">, "size" | "value" | "defaultValue" | "prefix"> {
  /** Current text (controlled). */
  value?: string;
  /** Starting text (uncontrolled). Also what a form reset goes back to. */
  defaultValue?: string;
  /** Called with the new text on every edit, clear and form reset. */
  onValueChange?: (value: string) => void;
  /** Height and text size. Touch screens get at least 44 px whatever the size. */
  size?: FieldSize;
  /** Icon at the start (e.g. a search glass or envelope). Decorative. */
  leadingIcon?: ReactNode;
  /** Icon or short text at the end. Decorative. */
  trailingIcon?: ReactNode;
  /** Shows a clear (×) button when there is text. */
  clearable?: boolean;
  /** Accessible name of the clear button. Default "Clear". */
  clearLabel?: string;
  /** For type="password": adds a show/hide button. Default true. */
  revealable?: boolean;
  /** Shows a spinner at the end and sets aria-busy (e.g. checking a username). */
  loading?: boolean;
  /** Marks the field invalid (red outline, aria-invalid). Inside a Field with an error this is automatic. */
  invalid?: boolean;
  /** Extra content inside the box after the input (buttons). */
  endSlot?: ReactNode;
  /** Class for the outer box. */
  className?: string;
  /** Class for the inner <input>. */
  inputClassName?: string;
}

/**
 * Single-line text field. A real <input> with the library's box around it: icons,
 * clear, password reveal, loading. Reads id, hint and error from a surrounding Field.
 */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  {
    value: valueProp,
    defaultValue = "",
    onValueChange,
    onChange,
    size = "md",
    leadingIcon,
    trailingIcon,
    clearable,
    clearLabel = "Clear",
    revealable = true,
    loading,
    invalid,
    endSlot,
    className,
    inputClassName,
    type = "text",
    readOnly,
    disabled,
    required,
    id,
    "aria-describedby": describedBy,
    ...rest
  },
  ref,
) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "TextInput");
  const field = useField();
  const ctl = useFieldControl({ id, "aria-describedby": describedBy, invalid, required, disabled });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [revealed, setRevealed] = useState(false);
  useFormReset(inputRef, () => setValue(defaultValue));
  useEffect(() => field?.setLength(value.length), [field, value]);
  // Back to type="password" on submit, so password managers recognise the field and offer to save it.
  useEffect(() => {
    if (!revealed) return;
    const form = inputRef.current?.form;
    if (!form) return;
    const hide = () => setRevealed(false);
    form.addEventListener("submit", hide, true);
    return () => form.removeEventListener("submit", hide, true);
  }, [revealed]);

  const isPassword = type === "password";
  const showClear = clearable && value !== "" && !ctl.disabled && !readOnly;
  const { invalid: isInvalid, ...ctlAttrs } = ctl;

  return (
    <div
      className={cx("lk-control lk-input", className)}
      data-size={size}
      data-invalid={isInvalid || undefined}
      data-disabled={ctl.disabled || undefined}
      data-readonly={readOnly || undefined}
      onPointerDown={(e) => {
        // Clicking the padding or an icon focuses the input, like a native field.
        if (e.target === e.currentTarget || (e.target as HTMLElement).closest(".lk-control__icon")) {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }}
    >
      {leadingIcon && <span className="lk-control__icon">{leadingIcon}</span>}
      <input
        ref={(n) => {
          inputRef.current = n;
          if (typeof ref === "function") ref(n);
          else if (ref) ref.current = n;
        }}
        {...rest}
        {...ctlAttrs}
        type={isPassword && revealed ? "text" : type}
        className={cx("lk-control__input", inputClassName)}
        value={value}
        readOnly={readOnly}
        aria-busy={loading || undefined}
        onChange={(e) => {
          onChange?.(e);
          setValue(e.target.value);
        }}
      />
      {(showClear || loading || trailingIcon || (isPassword && revealable) || endSlot) && (
        <span className="lk-control__end">
          {loading && <Spinner />}
          {showClear && (
            <button
              type="button"
              className="lk-ctlbtn"
              data-kind="clear"
              aria-label={clearLabel}
              tabIndex={-1}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setValue("");
                inputRef.current?.focus();
              }}
            >
              {Icons.clear}
            </button>
          )}
          {isPassword && revealable && (
            <button
              type="button"
              className="lk-ctlbtn"
              aria-label={revealed ? "Hide password" : "Show password"}
              aria-controls={ctl.id}
              disabled={ctl.disabled}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setRevealed((r) => !r)}
            >
              {revealed ? Icons.eyeOff : Icons.eye}
            </button>
          )}
          {trailingIcon && <span className="lk-control__icon" aria-hidden="true">{trailingIcon}</span>}
          {endSlot}
        </span>
      )}
    </div>
  );
});
