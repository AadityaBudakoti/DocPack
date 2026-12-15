import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef, type CSSProperties, type ReactNode } from "react";
import type { Tone } from "@aadi-ui/core";
import { useControllableState, useFormReset } from "../hooks";
import { cx } from "../utils";
import "./slider.css";

export interface SliderProps
  extends Omit<ComponentPropsWithoutRef<"input">, "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step" | "children"> {
  /** Current value (controlled). */
  value?: number;
  /** Initial value when uncontrolled. */
  defaultValue?: number;
  /** Called with the new value. */
  onValueChange?: (value: number) => void;
  /** Fires once when the user lets go (use for expensive work like saving). */
  onValueCommit?: (value: number) => void;
  /** Lowest value. Default 0. */
  min?: number;
  /** Highest value. Default 100. */
  max?: number;
  /** Step between values. Default 1. */
  step?: number;
  /** Spoken value, e.g. v => `${v} percent`. Screen readers otherwise read the bare number. */
  formatValue?: (value: number) => string;
  /** Icons or text at the ends (e.g. quiet / loud speaker). Decorative. */
  startAdornment?: ReactNode;
  /** Content after the track (an icon or the value). */
  endAdornment?: ReactNode;
  /** Colour of the filled part. Default "blue". */
  tone?: Tone;
}

/**
 * A native range input with custom visuals: keyboard (arrows, PageUp/Down, Home/End),
 * RTL, touch, forms and screen readers all work the way the platform intends.
 */
export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    value: valueProp,
    defaultValue,
    onValueChange,
    onValueCommit,
    min = 0,
    max = 100,
    step = 1,
    formatValue,
    startAdornment,
    endAdornment,
    tone,
    disabled,
    className,
    style,
    onPointerUp,
    onKeyUp,
    ...rest
  },
  forwardedRef,
) {
  if (import.meta.env?.DEV && !(max > min)) console.warn(`[Slider] max (${max}) must be greater than min (${min}).`);
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const decimals = (String(step).split(".")[1] ?? "").length;
  // Snap to the step grid and round away float noise (0.1 + 0.2 = 0.30000000000000004).
  const snap = (v: number) => {
    if (!Number.isFinite(v)) return lo;
    const snapped = Math.round((v - lo) / step) * step + lo;
    return Number(Math.min(hi, Math.max(lo, snapped)).toFixed(decimals));
  };
  const initial = snap(defaultValue ?? lo);
  const [raw, setValue] = useControllableState(valueProp, initial, onValueChange, "Slider");
  const value = snap(raw);
  const pct = hi === lo ? 0 : ((value - lo) / (hi - lo)) * 100;
  const inputRef = useRef<HTMLInputElement | null>(null);
  useFormReset(inputRef, () => setValue(initial));
  const lastCommitted = useRef(value);

  const commit = () => {
    if (lastCommitted.current !== value) {
      lastCommitted.current = value;
      onValueCommit?.(value);
    }
  };
  useEffect(() => {
    if (valueProp === undefined) return;
    lastCommitted.current = snap(valueProp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={cx("lk-slider", className)}
      data-disabled={disabled || undefined}
      data-tone={tone}
      style={{ ...style, "--lk-slider-pct": `${pct}%` } as CSSProperties}
    >
      {startAdornment != null && <span className="lk-slider__adorn" aria-hidden="true">{startAdornment}</span>}
      <input
        ref={(node) => {
          inputRef.current = node;
          if (typeof forwardedRef === "function") forwardedRef(node);
          else if (forwardedRef) forwardedRef.current = node;
        }}
        type="range"
        className="lk-slider__input lk-focusable"
        min={lo}
        max={hi}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={formatValue?.(value)}
        onChange={(e) => setValue(snap(e.currentTarget.valueAsNumber))}
        onPointerUp={(e) => {
          onPointerUp?.(e);
          commit();
        }}
        onKeyUp={(e) => {
          onKeyUp?.(e);
          commit();
        }}
        {...rest}
      />
      {endAdornment != null && <span className="lk-slider__adorn" aria-hidden="true">{endAdornment}</span>}
    </div>
  );
});
