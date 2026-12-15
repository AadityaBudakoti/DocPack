import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cx } from "../utils";
import "./number-field.css";

export interface NumberFieldProps {
  /** Current value (controlled); NaN shows the placeholder. */
  value: number;
  /** Called with the new value. */
  onValueChange: (v: number) => void;
  /** Lowest value allowed. */
  min?: number;
  /** Highest value allowed. */
  max?: number;
  /** Arrow-key and button step (Shift × 10). Default 1. */
  step?: number;
  /** Shown after the number, e.g. "pt", "%", "×". */
  unit?: string;
  /** Visible label (Pages shows these under or beside fields). */
  label?: string;
  /** Accessible name, for when there is no visible label. */
  "aria-label"?: string;
  /** Disables the control: not focusable or clickable, shown dimmed. */
  disabled?: boolean;
  /** Width of the text box in characters. Default 4. */
  width?: number;
  /**
   * Old name for `width`; still works.
   * @deprecated Use `width` (`size` is reserved for "sm" | "md" | "lg" across the kit).
   */
  size?: number;
  /** Shown when value is NaN, e.g. a selection with mixed sizes. */
  placeholder?: string;
  /** Extra class on the root element. */
  className?: string;
}

const decimalsOf = (n: number) => (String(n).split(".")[1] ?? "").length;

/**
 * Number box with stepper arrows (Pages/Keynote style). Accepts "12", "12pt", "12,5";
 * Up/Down step, Shift ×10, Enter commits, Esc reverts, bad input reverts on blur.
 */
export function NumberField({ value, onValueChange, min = -Infinity, max = Infinity, step = 1, unit, label, disabled, width, size: sizeDeprecated, placeholder = "–", className, ...rest }: NumberFieldProps) {
  const id = useId();
  const decimals = Math.max(decimalsOf(step), decimalsOf(value));
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(decimals))) : "");
  const [text, setText] = useState(fmt(value));
  const editing = useRef(false);
  const selectOnMouseUp = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const round = (v: number) => Number((Math.round(v / step) * step).toFixed(Math.max(decimals, decimalsOf(step))));
  const parse = (t: string): number | null => {
    const cleaned = t.trim().replace(",", ".").replace(/[^\d.+-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };

  const commit = () => {
    editing.current = false;
    const n = parse(text);
    if (n === null) {
      setText(fmt(value)); // revert garbage instead of setting NaN
      return;
    }
    const next = clamp(n);
    setText(fmt(next));
    if (next !== value) onValueChange(next);
  };

  const nudge = (dir: 1 | -1, big = false) => {
    // Mixed/empty value: step from the minimum (or 0) instead of from NaN.
    const base = parse(text) ?? (Number.isFinite(value) ? value : Number.isFinite(min) ? min : 0);
    const next = clamp(round(base + dir * step * (big ? 10 : 1)));
    editing.current = false;
    setText(fmt(next));
    if (next !== value) onValueChange(next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      nudge(e.key === "ArrowUp" ? 1 : -1, e.shiftKey);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      nudge(e.key === "PageUp" ? 1 : -1, true);
    } else if (e.key === "Home" && Number.isFinite(min)) {
      e.preventDefault();
      setText(fmt(min));
      onValueChange(min);
    } else if (e.key === "End" && Number.isFinite(max)) {
      e.preventDefault();
      setText(fmt(max));
      onValueChange(max);
    } else if (e.key === "Enter") {
      commit();
    } else if (e.key === "Escape") {
      if (editing.current) {
        e.stopPropagation(); // revert first; a second Esc can close the surrounding popover
        editing.current = false;
        setText(fmt(value));
      }
    }
  };

  return (
    <div className={cx("lk-num", className)} data-disabled={disabled || undefined}>
      {label && (
        <label htmlFor={id} className="lk-num__label">
          {label}
        </label>
      )}
      <div className="lk-num__box">
        <input
          id={id}
          className="lk-num__input"
          type="text"
          inputMode="decimal"
          role="spinbutton"
          aria-valuenow={Number.isFinite(value) ? value : undefined}
          aria-valuemin={Number.isFinite(min) ? min : undefined}
          aria-valuemax={Number.isFinite(max) ? max : undefined}
          aria-valuetext={!Number.isFinite(value) ? "Mixed" : unit ? `${fmt(value)} ${unit}` : undefined}
          placeholder={placeholder}
          aria-label={rest["aria-label"]}
          size={width ?? sizeDeprecated ?? 4}
          value={text}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onFocus={(e) => e.currentTarget.select()}
          // Safari clears a focus-time selection on mouseup, so typing would append
          // ("13" + "15" = 1315). Keep the selection when the click is what focused us.
          onPointerDown={(e) => {
            selectOnMouseUp.current = document.activeElement !== e.currentTarget;
          }}
          onMouseUp={(e) => {
            if (selectOnMouseUp.current) {
              e.preventDefault();
              e.currentTarget.select();
              selectOnMouseUp.current = false;
            }
          }}
          onChange={(e) => {
            editing.current = true;
            setText(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={onKey}
        />
        {unit && <span className="lk-num__unit" aria-hidden="true">{unit}</span>}
        <span className="lk-num__steps" aria-hidden="true">
          <button type="button" tabIndex={-1} disabled={disabled || value >= max} onClick={() => nudge(1)} onPointerDown={(e) => e.preventDefault()}>
            <svg viewBox="0 0 8 5" fill="currentColor"><path d="M4 0 8 5H0z" /></svg>
          </button>
          <button type="button" tabIndex={-1} disabled={disabled || value <= min} onClick={() => nudge(-1)} onPointerDown={(e) => e.preventDefault()}>
            <svg viewBox="0 0 8 5" fill="currentColor"><path d="M4 5 0 0h8z" /></svg>
          </button>
        </span>
      </div>
    </div>
  );
}
