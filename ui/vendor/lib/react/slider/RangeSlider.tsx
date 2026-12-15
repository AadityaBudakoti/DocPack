import { cx } from "../utils";
import "./slider.css";

export interface RangeSliderProps {
  /** Lowest value of the track. */
  min: number;
  /** Highest value of the track; the upper thumb at `max` reads "or more". */
  max: number;
  /** Step between values; also the smallest gap the two thumbs keep. Default 1. */
  step?: number;
  /** Selected range `[low, high]` (controlled). */
  value: [number, number];
  /** Called with the new `[low, high]` range while either thumb moves. */
  onValueChange?: (v: [number, number]) => void;
  /**
   * Old name for `onValueChange`; still works.
   * @deprecated Use `onValueChange`.
   */
  onChange?: (v: [number, number]) => void;
  /** Text for a value ("₹500"). */
  format?: (n: number) => string;
  /** Name of the range ("Price"); the thumbs are read as "Minimum price" and "Maximum price". */
  label: string;
  /** Any CSS colour for the selected span (defaults to the app accent). */
  accent?: string;
  /** Extra class on the root element. */
  className?: string;
}

/** Two-thumb range: two native sliders on one track (each keyboard- and screen-reader-operable). */
export function RangeSlider({ min, max, step = 1, value, onValueChange, onChange: onChangeOld, format = String, label, accent, className }: RangeSliderProps) {
  const onChange = (v: [number, number]) => (onValueChange ?? onChangeOld)?.(v);
  const [a, b] = value;
  const pa = ((a - min) / (max - min)) * 100;
  const pb = ((b - min) / (max - min)) * 100;
  const gap = step;
  return (
    <div className={cx("lk-range", className)} role="group" aria-label={label}>
      <div className="lk-range__vals" aria-hidden="true">
        <span>{format(a)}</span>
        <span>{b >= max ? `${format(max)}+` : format(b)}</span>
      </div>
      <div className="lk-range__track" style={{ ["--a" as string]: `${pa}%`, ["--b" as string]: `${pb}%`, ...(accent ? { ["--_acc" as string]: accent } : {}) }}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={a}
          aria-label={`Minimum ${label.toLowerCase()}`}
          aria-valuetext={format(a)}
          onChange={(e) => onChange([Math.min(+e.target.value, b - gap), b])}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={b}
          aria-label={`Maximum ${label.toLowerCase()}`}
          aria-valuetext={b >= max ? `${format(max)} or more` : format(b)}
          onChange={(e) => onChange([a, Math.max(+e.target.value, a + gap)])}
        />
      </div>
    </div>
  );
}
