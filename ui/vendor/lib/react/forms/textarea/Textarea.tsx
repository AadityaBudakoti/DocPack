import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { useControllableState, useFormReset, useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { useField, useFieldControl } from "../field/Field";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./textarea.css";

export interface TextareaProps extends Omit<ComponentPropsWithoutRef<"textarea">, "value" | "defaultValue" | "rows"> {
  /** Current text (controlled). */
  value?: string;
  /** Starting text (uncontrolled); also restored on form reset. */
  defaultValue?: string;
  /** Called with the new text on every edit and on form reset. */
  onValueChange?: (value: string) => void;
  /** Rows shown when empty. Default 3. */
  minRows?: number;
  /** Grows with the text up to this many rows, then scrolls. Default 10. Set equal to minRows for a fixed height. */
  maxRows?: number;
  /** Lets people drag the corner to resize. "none" (default, since it grows by itself) or "vertical". */
  resize?: "none" | "vertical";
  size?: FieldSize;
  /** Marks the field invalid. Automatic inside a Field with an error. */
  invalid?: boolean;
  className?: string;
}

/** Multi-line text that grows as you type (between min and max rows). Counter via Field `maxLength`. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { value: valueProp, defaultValue = "", onValueChange, onChange, minRows = 3, maxRows = 10, resize = "none", size = "md", invalid, className, id, required, disabled, readOnly, "aria-describedby": describedBy, style, ...rest },
  ref,
) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "Textarea");
  const field = useField();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": describedBy, invalid, required, disabled });
  const el = useRef<HTMLTextAreaElement | null>(null);
  const userSized = useRef(false);
  useFormReset(el, () => setValue(defaultValue));
  useEffect(() => field?.setLength(value.length), [field, value]);

  // Auto-grow: measure the content height with height:auto, then clamp to min/max rows.
  useIsoLayoutEffect(() => {
    const t = el.current;
    if (!t || userSized.current) return;
    const cs = getComputedStyle(t);
    const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const min = line * minRows + pad;
    const max = line * Math.max(minRows, maxRows) + pad;
    t.style.height = "auto";
    const next = Math.min(max, Math.max(min, t.scrollHeight));
    t.style.height = `${next}px`;
    t.style.overflowY = t.scrollHeight > max + 1 ? "auto" : "hidden";
  }, [value, minRows, maxRows, size]);

  return (
    <div className={cx("lk-control lk-textarea", className)} data-size={size} data-invalid={isInvalid || undefined} data-disabled={ctl.disabled || undefined} data-readonly={readOnly || undefined}>
      <textarea
        ref={(n) => {
          el.current = n;
          if (typeof ref === "function") ref(n);
          else if (ref) ref.current = n;
        }}
        {...rest}
        {...ctl}
        readOnly={readOnly}
        rows={minRows}
        className="lk-control__input lk-textarea__input"
        style={{ resize, ...style }}
        value={value}
        onPointerDown={(e) => {
          // A drag on the resize corner means the person sized it: stop auto-growing over them.
          const r = e.currentTarget.getBoundingClientRect();
          if (resize !== "none" && e.clientX > r.right - 18 && e.clientY > r.bottom - 18) userSized.current = true;
          rest.onPointerDown?.(e);
        }}
        onChange={(e) => {
          onChange?.(e);
          setValue(e.target.value);
        }}
      />
    </div>
  );
});
