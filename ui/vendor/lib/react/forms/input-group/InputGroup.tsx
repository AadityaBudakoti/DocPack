import { forwardRef, isValidElement, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cx } from "../../utils";
import { FieldProvider, useField, type FieldContextValue } from "../field/Field";
import { Icons } from "../shared/icons";
import { joinIds } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./input-group.css";

export interface InputGroupProps {
  /** Before the input: text ("₹", "+91", "https://") or a button. Text add-ons are read with the field (aria-describedby). */
  prefix?: ReactNode;
  /** After the input: text (".com", "kg", "/month") or a button (Copy, Apply). */
  suffix?: ReactNode;
  /** "segment" (default): add-ons sit on a tinted segment with a divider. "inline": plain grey text inside the box (good for a currency sign). */
  variant?: "segment" | "inline";
  /** Should match the input's size. */
  size?: FieldSize;
  /** The control (TextInput, Select, NumberField…). Its own border is removed; the group draws one around everything. */
  children: ReactNode;
  className?: string;
}

/**
 * Joins add-ons and a control into one box with one focus ring. Text add-ons are
 * linked to the input, so “₹” and “/month” are read with the field.
 */
export function InputGroup({ prefix, suffix, variant = "segment", size = "md", children, className }: InputGroupProps) {
  const auto = useId();
  const field = useField();
  const textual = (n: ReactNode) => n != null && n !== false && !isValidElement(n);
  const preId = textual(prefix) ? `${auto}-pre` : undefined;
  const sufId = textual(suffix) ? `${auto}-suf` : undefined;
  const ctx = useMemo<FieldContextValue | null>(() => {
    if (!preId && !sufId) return field;
    const base: FieldContextValue = field ?? { id: `${auto}-input`, labelId: "", invalid: false, required: false, disabled: false, setLength: () => {} };
    return { ...base, describedBy: joinIds(preId, sufId, base.describedBy) };
  }, [field, preId, sufId, auto]);

  const addon = (n: ReactNode, side: "pre" | "suf", id?: string) =>
    n == null || n === false ? null : (
      <span id={id} className="lk-igroup__addon" data-side={side} data-kind={id ? "text" : "control"}>
        {n}
      </span>
    );

  return (
    <div className={cx("lk-igroup", className)} data-size={size} data-variant={variant}>
      {addon(prefix, "pre", preId)}
      <FieldProvider value={ctx}>{children}</FieldProvider>
      {addon(suffix, "suf", sufId)}
    </div>
  );
}

export interface CopyButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "value" | "children"> {
  /** Text to copy. */
  value: string;
  /** Button text. Default "Copy". */
  label?: string;
  /** Text shown (and announced) after copying. Default "Copied". */
  copiedLabel?: string;
  /** Called after a successful copy. */
  onCopied?: () => void;
}

/** “Copy” button for an InputGroup suffix. Shows a tick and announces “Copied”; falls back to selecting the text if the clipboard is blocked. */
export const CopyButton = forwardRef<HTMLButtonElement, CopyButtonProps>(function CopyButton({ value, label = "Copy", copiedLabel = "Copied", onCopied, className, onClick, ...rest }, ref) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={cx("lk-igroup__btn", className)}
        data-state={state}
        {...rest}
        onClick={async (e) => {
          onClick?.(e);
          let ok = false;
          try {
            await navigator.clipboard.writeText(value);
            ok = true;
          } catch {
            // Clipboard blocked (permissions, insecure context): select the text so Ctrl/⌘+C works.
            const input = e.currentTarget.closest(".lk-igroup")?.querySelector("input");
            input?.focus();
            input?.select();
          }
          setState(ok ? "copied" : "failed");
          if (ok) onCopied?.();
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setState("idle"), 1800);
        }}
      >
        <span className="lk-igroup__btnicon">{state === "copied" ? Icons.check : Icons.copy}</span>
        <span>{state === "copied" ? copiedLabel : label}</span>
      </button>
      <span className="lk-sr-only" role="status">
        {state === "copied" ? copiedLabel : state === "failed" ? "Couldn’t copy. The text is selected; press Control C or Command C." : ""}
      </span>
    </>
  );
});
