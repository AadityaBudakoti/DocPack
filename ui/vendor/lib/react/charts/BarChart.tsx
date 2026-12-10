import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { springs, type Tone } from "@lib/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import { niceTicks, useWidth } from "./scale";
import "./charts.css";

export interface BarDatum {
  label: string;
  value: number | null | undefined;
}

export interface BarChartProps {
  data: BarDatum[];
  /** Required: names the chart for screen readers and captions the data table. */
  title: string;
  tone?: Tone;
  height?: number;
  /** Full value text (callout, screen readers). */
  formatValue?: (v: number) => string;
  /** Short axis labels, e.g. 12K. Defaults to compact notation. */
  formatAxis?: (v: number) => string;
  /** Unit spoken after values, e.g. "units". */
  unit?: string;
  /** Index to highlight from outside (e.g. "this month"). */
  defaultSelected?: number | null;
  onSelect?: (index: number | null) => void;
  className?: string;
  style?: CSSProperties;
}

const PAD_TOP = 44; // room for the callout
const PAD_BOTTOM = 26;
const AXIS_W = 44;

/**
 * Bar chart in the style of Apple's charts: rounded bars, quiet gridlines, values on
 * the trailing edge, and a callout for the bar under the pointer or keyboard focus.
 */
export function BarChart({
  data,
  title,
  tone = "blue",
  height = 260,
  formatValue = (v) => v.toLocaleString(),
  formatAxis,
  unit,
  defaultSelected = null,
  onSelect,
  className,
  style,
}: BarChartProps) {
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const width = useWidth(wrap);
  const clipId = "lkc" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [selected, setSelected] = useState<number | null>(defaultSelected);
  const [announce, setAnnounce] = useState("");
  const axisFmt = useMemo(
    () => formatAxis ?? ((v: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(v)),
    [formatAxis],
  );

  const clean = data.map((d) => ({ label: d.label, value: typeof d.value === "number" && Number.isFinite(d.value) ? d.value : null }));
  const values = clean.map((d) => d.value).filter((v): v is number => v !== null);
  const ticks = niceTicks(values.length ? Math.min(...values) : 0, values.length ? Math.max(...values) : 1, height < 200 ? 3 : 4);
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;

  const plotW = Math.max(40, width - AXIS_W);
  const plotH = Math.max(40, height - PAD_TOP - PAD_BOTTOM);
  const y = (v: number) => PAD_TOP + ((hi - v) / (hi - lo)) * plotH;
  const zeroY = y(0);
  const n = Math.max(clean.length, 1);
  const band = plotW / n;
  const barW = Math.max(2, Math.min(band * 0.62, 44));
  const radius = Math.min(6, barW / 2);
  const barX = (i: number) => i * band + (band - barW) / 2;
  // Thin out x labels until they fit (~36px each), always keeping first and last.
  const labelStep = Math.max(1, Math.ceil(36 / band));

  const select = (i: number | null, speak = false) => {
    setSelected(i);
    onSelect?.(i);
    if (speak && i !== null) {
      const d = clean[i]!;
      setAnnounce(`${d.label}: ${d.value === null ? "no data" : formatValue(d.value)}${unit && d.value !== null ? ` ${unit}` : ""}`);
    }
  };

  useEffect(() => setSelected(defaultSelected), [defaultSelected]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = clean.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = selected === null ? 0 : Math.min(last, selected + 1);
    else if (e.key === "ArrowLeft") next = selected === null ? last : Math.max(0, selected - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") {
      select(null);
      return;
    } else return;
    e.preventDefault();
    select(next, true);
  };

  // Pointer anywhere in a bar's column selects it: thin bars are easy to hit.
  const fromPointer = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return null;
    const i = Math.floor((clientX - r.left) / band);
    return i >= 0 && i < clean.length ? i : null;
  };

  const sel = selected !== null ? clean[selected] : undefined;
  const calloutX = selected !== null ? Math.min(Math.max(barX(selected) + barW / 2, 60), plotW - 60) : 0;
  const transition = (i: number) =>
    reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide, delay: Math.min(i * 0.03, 0.3) };

  return (
    <figure className={cx("lk-chart", className)} style={style} data-tone={tone}>
      <figcaption className="lk-sr-only">{title}</figcaption>
      <div
        ref={wrap}
        className="lk-chart__plot lk-focusable"
        style={{ height }}
        dir="ltr" // time runs left to right even on RTL pages
        tabIndex={0}
        role="group"
        aria-label={`${title}. Use left and right arrow keys to read values.`}
        onKeyDown={onKey}
        onPointerMove={(e) => e.pointerType !== "touch" && select(fromPointer(e.clientX))}
        onPointerDown={(e) => select(fromPointer(e.clientX), true)}
        onPointerLeave={(e) => e.pointerType !== "touch" && select(defaultSelected)}
        onBlur={() => select(defaultSelected)}
      >
        <svg width={width} height={height} className="lk-chart__svg" aria-hidden="true">
          <defs>
            {/* Bars extend past the zero line and are clipped there, so only the far end is rounded. */}
            <clipPath id={`${clipId}-pos`}>
              <rect x="0" y="0" width={plotW} height={zeroY} />
            </clipPath>
            <clipPath id={`${clipId}-neg`}>
              <rect x="0" y={zeroY} width={plotW} height={height - zeroY} />
            </clipPath>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1="0" x2={plotW} y1={y(t)} y2={y(t)} className={t === 0 ? "lk-chart__zero" : "lk-chart__grid"} />
              <text x={plotW + 8} y={y(t)} dy="0.35em" className="lk-chart__axis">
                {axisFmt(t)}
              </text>
            </g>
          ))}
          {/* Clip on a plain <g>: a clip-path on an animated element is not reliable everywhere. */}
          {(["pos", "neg"] as const).map((side) => (
            <g key={side} clipPath={`url(#${clipId}-${side})`}>
              {clean.map((d, i) => {
                if (d.value === null || (side === "pos") !== d.value >= 0) return null;
                const pos = side === "pos";
                const h = Math.max(Math.abs(y(d.value) - zeroY), d.value === 0 ? 0 : 1.5);
                const dim = selected !== null && selected !== i;
                return (
                  <motion.rect
                    key={i}
                    className="lk-chart__bar"
                    x={barX(i)}
                    width={barW}
                    rx={radius}
                    initial={reduced ? false : { y: zeroY - (pos ? 0 : radius), height: radius }}
                    animate={{
                      y: pos ? zeroY - h : zeroY - radius,
                      height: h + radius,
                      opacity: dim ? 0.32 : 1,
                    }}
                    transition={{ y: transition(i), height: transition(i), opacity: { duration: 0.18 } }}
                  />
                );
              })}
            </g>
          ))}
          {clean.map((d, i) =>
            i % labelStep === 0 || i === clean.length - 1 ? (
              <text
                key={i}
                x={barX(i) + barW / 2}
                y={height - 8}
                textAnchor="middle"
                className="lk-chart__axis"
                data-selected={selected === i || undefined}
              >
                {d.label.length > 6 && band < 60 ? d.label.slice(0, 3) : d.label}
              </text>
            ) : null,
          )}
        </svg>
        {sel && (
          <div className="lk-chart__callout" style={{ transform: `translateX(${calloutX}px) translateX(-50%)` }} aria-hidden="true">
            <span className="lk-chart__callout-label">{sel.label}</span>
            <span className="lk-chart__callout-value">
              {sel.value === null ? "No data" : formatValue(sel.value)}
              {unit && sel.value !== null && <small> {unit}</small>}
            </span>
          </div>
        )}
      </div>
      <div className="lk-sr-only" aria-live="polite">{announce}</div>
      <table className="lk-sr-only">
        <caption>{title}</caption>
        <tbody>
          {clean.map((d, i) => (
            <tr key={i}>
              <th scope="row">{d.label}</th>
              <td>{d.value === null ? "No data" : `${formatValue(d.value)}${unit ? ` ${unit}` : ""}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
