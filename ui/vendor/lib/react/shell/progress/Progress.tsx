import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { numberFormat, type Size } from "../internal";
import "./progress.css";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

function percentText(value: number, max: number, locale?: string) {
  return numberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(max > 0 ? value / max : 0);
}

interface ProgressBase {
  /** Current value. `null`/`undefined` = indeterminate (unknown duration). Values outside 0…max are clamped. */
  value?: number | null;
  /** Value at 100% (default 100). Zero or negative is treated as "nothing to do": shown as complete. */
  max?: number;
  /** Required accessible name: what is progressing ("Uploading report.pdf"). Shown as visible text with `showLabel`. */
  label: string;
  /** Show the label above the bar / under the ring. */
  showLabel?: boolean;
  /** Show the value as text ("42%"), or a custom string from `formatValue`. */
  showValue?: boolean;
  /** Custom value text, shown and read (e.g. "12 of 30 files", "2.1 MB of 5 MB"). Default: percent in the locale. */
  formatValue?: (value: number, max: number) => string;
  /** Locale for the default percent text. */
  locale?: string;
  /** Colour family (default blue). Use green for "done", red for errors. */
  tone?: Tone;
  /** sm, md (default), lg: bar thickness / ring diameter. */
  size?: Size;
  className?: string;
  style?: CSSProperties;
}

export interface ProgressBarProps extends ProgressBase {
  /** Secondary "buffered" value (video loading ahead of playback). Drawn lighter behind the value. */
  buffer?: number | null;
}

/** Linear progress: determinate, indeterminate, or with a buffer. role=progressbar with readable value text. */
export function ProgressBar({ value, max = 100, buffer, label, showLabel = false, showValue = false, formatValue, locale, tone = "blue", size = "md", className, style }: ProgressBarProps) {
  const reduced = useReducedMotion();
  const indeterminate = !finite(value);
  const m = max > 0 ? max : 1;
  const v = indeterminate ? 0 : max > 0 ? clamp(value!, 0, m) : m;
  const text = indeterminate ? undefined : formatValue ? formatValue(v, m) : percentText(v, m, locale);
  const b = finite(buffer) ? clamp(buffer, 0, m) : null;
  return (
    <div className={cx("lk-progress", className)} data-tone={tone} data-size={size} style={style}>
      {(showLabel || (showValue && text)) && (
        <div className="lk-progress__top" aria-hidden="true">
          {showLabel && <span className="lk-progress__label">{label}</span>}
          {showValue && text && <span className="lk-progress__value">{text}</span>}
        </div>
      )}
      <div
        className="lk-progress__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : m}
        aria-valuenow={indeterminate ? undefined : v}
        aria-valuetext={text}
        aria-busy={indeterminate || undefined}
        data-indeterminate={indeterminate || undefined}
        data-still={reduced || undefined}
      >
        {b !== null && <span className="lk-progress__buffer" style={{ transform: `scaleX(${b / m})` }} />}
        <span className="lk-progress__fill" style={indeterminate ? undefined : { transform: `scaleX(${v / m})` }} />
      </div>
    </div>
  );
}

export interface ProgressRingProps extends ProgressBase {
  /** Ring diameter in px; overrides `size`. */
  diameter?: number;
  /** Stroke width in px (default scales with the diameter). */
  thickness?: number;
  /** Content in the middle instead of the value text (an icon, "3/5"). */
  children?: ReactNode;
}

/** Circular progress (Activity-ring style) with the value in the middle. */
export function ProgressRing({ value, max = 100, label, showLabel = false, showValue = true, formatValue, locale, tone = "blue", size = "md", diameter, thickness, children, className, style }: ProgressRingProps) {
  const reduced = useReducedMotion();
  const d = diameter ?? (size === "sm" ? 36 : size === "lg" ? 120 : 72);
  const t = thickness ?? Math.max(3, Math.round(d / 9));
  const r = (d - t) / 2;
  const c = 2 * Math.PI * r;
  const indeterminate = !finite(value);
  const m = max > 0 ? max : 1;
  const v = indeterminate ? 0 : max > 0 ? clamp(value!, 0, m) : m;
  const text = indeterminate ? undefined : formatValue ? formatValue(v, m) : percentText(v, m, locale);
  const frac = indeterminate ? 0.28 : v / m;
  const showCenter = d >= 48 && (children != null || (showValue && text));
  return (
    <div className={cx("lk-ring", className)} data-tone={tone} style={style}>
      <div
        className="lk-ring__dial"
        role="progressbar"
        aria-label={label}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : m}
        aria-valuenow={indeterminate ? undefined : v}
        aria-valuetext={text}
        aria-busy={indeterminate || undefined}
        data-indeterminate={indeterminate || undefined}
        data-still={reduced || undefined}
        style={{ width: d, height: d }}
      >
        <svg width={d} height={d} viewBox={`0 0 ${d} ${d}`} aria-hidden="true" focusable="false">
          <circle className="lk-ring__track" cx={d / 2} cy={d / 2} r={r} strokeWidth={t} />
          <circle
            className="lk-ring__fill"
            cx={d / 2}
            cy={d / 2}
            r={r}
            strokeWidth={t}
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - frac)}
            // A rounded cap on an empty ring would draw a dot: hide it at 0.
            strokeLinecap={frac > 0 ? "round" : "butt"}
            transform={`rotate(-90 ${d / 2} ${d / 2})`}
          />
        </svg>
        {showCenter && (
          <span className="lk-ring__center" aria-hidden="true" style={{ fontSize: Math.max(11, Math.round(d / 4.6)) }}>
            {children ?? text}
          </span>
        )}
      </div>
      {showLabel && (
        <span className="lk-ring__label" aria-hidden="true">
          {label}
        </span>
      )}
    </div>
  );
}

export interface SegmentedProgressProps extends HTMLAttributes<HTMLDivElement> {
  /** Number of segments (steps). */
  steps: number;
  /** Completed segments (0…steps). The next one is drawn as "current". */
  value: number;
  /** Required accessible name ("Profile setup"). */
  label: string;
  /** Optional name per step, used in the value text ("Step 2 of 4: Address"). */
  stepLabels?: string[];
  /** Show "Step 2 of 4" (and the step name) under the bar. */
  showValue?: boolean;
  /** Colour family (default blue). */
  tone?: Tone;
  /** Bar thickness: sm 4px, md 6px (default), lg 8px. */
  size?: Size;
  className?: string;
}

/** Progress in discrete steps (onboarding, stories). */
export function SegmentedProgress({ steps, value, label, stepLabels, showValue = false, tone = "blue", size = "md", className, ...rest }: SegmentedProgressProps) {
  const n = Math.max(1, Math.floor(steps));
  const done = clamp(Math.floor(value), 0, n);
  const cur = Math.min(done + 1, n);
  const name = stepLabels?.[done === n ? n - 1 : done];
  const text = done >= n ? `All ${n} steps complete` : `Step ${cur} of ${n}${name ? `: ${name}` : ""}`;
  return (
    <div className={cx("lk-segprog", className)} data-tone={tone} data-size={size} {...rest}>
      <div className="lk-segprog__bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={n} aria-valuenow={done} aria-valuetext={text}>
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className="lk-segprog__seg" data-state={i < done ? "done" : i === done ? "current" : "todo"} />
        ))}
      </div>
      {showValue && (
        <span className="lk-segprog__text" aria-hidden="true">
          {text}
        </span>
      )}
    </div>
  );
}
