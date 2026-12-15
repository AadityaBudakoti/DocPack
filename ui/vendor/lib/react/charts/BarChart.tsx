import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import { niceTicks, useWidth } from "./scale";
import "./charts.css";

export interface BarDatum {
  label: string;
  /** Single-series value. Ignored when the chart has `series`. */
  value?: number | null | undefined;
  /** Grouped charts: one value per entry in `series`, same order. */
  values?: Array<number | null | undefined>;
  /**
   * Stable identity. With ids, bars keep their place when data is added or removed:
   * a new bar grows in, the others slide over. Without, bars are matched by position.
   */
  id?: string;
}

export interface BarSeries {
  label: string;
  tone?: Tone;
}

export interface BarChartProps {
  /** Bars: label and value. */
  data: BarDatum[];
  /** Required: names the chart for screen readers and captions the data table. */
  title: string;
  /**
   * Grouped bars: each datum shows one bar per series, side by side, each in its own tone.
   * Adds a legend and a callout that lists every series.
   */
  series?: BarSeries[];
  /** Bar colour for single-series charts (and the default for series without one). Default "blue". */
  tone?: Tone;
  /** Chart height in px. Default 200. */
  height?: number;
  /** Full value text (callout, screen readers). */
  formatValue?: (v: number) => string;
  /** Short axis labels, e.g. 12K. Defaults to compact notation. */
  formatAxis?: (v: number) => string;
  /** Unit spoken after values, e.g. "units". */
  unit?: string;
  /** Index to highlight from outside (e.g. "this month"). */
  defaultSelected?: number | null;
  /** Called with the selected bar index (click or arrow keys), or null. */
  onSelect?: (index: number | null) => void;
  /** Show the series legend under grouped charts. Default true. */
  legend?: boolean;
  /** Extra class on the root element. */
  className?: string;
  /** Inline styles for the root element. */
  style?: CSSProperties;
}

const PAD_TOP = 44; // room for the callout
const PAD_BOTTOM = 26;
const AXIS_W = 44;
const SERIES_TONES: Tone[] = ["blue", "teal", "orange", "purple", "pink", "green", "yellow", "indigo", "red"];

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Bar chart in the style of Apple's charts: rounded bars, quiet gridlines, values on
 * the trailing edge, and a callout for the column under the pointer or keyboard focus.
 * With `series`, each column holds a group of bars; the active column is lit and the
 * rest dim back.
 */
export function BarChart({
  data,
  title,
  series,
  tone = "blue",
  height = 260,
  formatValue = (v) => v.toLocaleString(),
  formatAxis,
  unit,
  defaultSelected = null,
  onSelect,
  legend = true,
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

  const grouped = !!series && series.length > 0;
  const seriesList: Required<BarSeries>[] = grouped
    ? series!.map((s, i) => ({ label: s.label, tone: s.tone ?? SERIES_TONES[i % SERIES_TONES.length]! }))
    : [{ label: title, tone }];
  const S = seriesList.length;

  // rows[i][s]: value of series s in column i (null = no data).
  const rows = data.map((d) => ({
    label: d.label,
    key: d.id ?? null,
    vals: grouped ? seriesList.map((_, s) => num(d.values?.[s])) : [num(d.value)],
  }));
  const values = rows.flatMap((r) => r.vals).filter((v): v is number => v !== null);
  const ticks = niceTicks(values.length ? Math.min(...values) : 0, values.length ? Math.max(...values) : 1, height < 200 ? 3 : 4);
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;

  const plotW = Math.max(40, width - AXIS_W);
  const plotH = Math.max(40, height - PAD_TOP - PAD_BOTTOM);
  const y = (v: number) => PAD_TOP + ((hi - v) / (hi - lo)) * plotH;
  const zeroY = y(0);
  const n = Math.max(rows.length, 1);
  const band = plotW / n;
  // Grouped: bars share ~78% of the band with small gaps; single: one bar at ~62%.
  const innerGap = grouped ? Math.max(2, Math.min(6, band * 0.04)) : 0;
  const groupW = grouped ? band * 0.78 : band * 0.62;
  const barW = Math.max(2, Math.min((groupW - innerGap * (S - 1)) / S, grouped ? 22 : 44));
  const radius = Math.min(6, barW / 2);
  const groupSpan = barW * S + innerGap * (S - 1);
  const barX = (i: number, s: number) => i * band + (band - groupSpan) / 2 + s * (barW + innerGap);
  const colCenter = (i: number) => i * band + band / 2;
  // Thin out x labels until they fit (~36px each), always keeping first and last.
  const labelStep = Math.max(1, Math.ceil(36 / band));

  const spoken = (i: number) => {
    const r = rows[i]!;
    const fmt = (v: number | null) => (v === null ? "no data" : `${formatValue(v)}${unit ? ` ${unit}` : ""}`);
    return grouped ? `${r.label}: ${seriesList.map((s, k) => `${s.label} ${fmt(r.vals[k]!)}`).join(", ")}` : `${r.label}: ${fmt(r.vals[0]!)}`;
  };

  const select = (i: number | null, speak = false) => {
    setSelected(i);
    onSelect?.(i);
    if (speak && i !== null) setAnnounce(spoken(i));
  };

  useEffect(() => setSelected(defaultSelected), [defaultSelected]);
  // Data shrank under the selection: drop it rather than point at nothing.
  useEffect(() => {
    if (selected !== null && selected >= rows.length) setSelected(null);
  }, [rows.length, selected]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = rows.length - 1;
    if (last < 0) return;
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

  // Pointer anywhere in a column selects it: thin bars are easy to hit.
  const fromPointer = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return null;
    const i = Math.floor((clientX - r.left) / band);
    return i >= 0 && i < rows.length ? i : null;
  };

  const sel = selected !== null ? rows[selected] : undefined;
  const transition = (i: number) =>
    reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide, delay: Math.min(i * 0.03, 0.3) };
  const slide = reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide };

  // Single series: callout centred over the bar, pinned to the top (unchanged).
  // Grouped: a taller callout beside the column so it doesn't cover the lit bars.
  // Wide enough for the longest series name (~7px a character) plus a value, within limits.
  const longest = Math.max(0, ...seriesList.map((x) => x.label.length));
  const CALLOUT_W = grouped ? Math.min(280, Math.max(168, 96 + longest * 7)) : 0;
  let calloutStyle: CSSProperties | undefined;
  if (selected !== null) {
    if (!grouped) {
      const cx_ = Math.min(Math.max(colCenter(selected), 60), plotW - 60);
      calloutStyle = { transform: `translateX(${cx_}px) translateX(-50%)` };
    } else {
      const right = selected * band + band + 6;
      const left = selected * band - 6 - CALLOUT_W;
      const x = right + CALLOUT_W <= plotW + AXIS_W ? right : Math.max(0, left);
      calloutStyle = { transform: `translateX(${x}px)`, top: 4 };
    }
  }

  return (
    <figure className={cx("lk-chart", grouped && "lk-chart--grouped", className)} style={style} data-tone={tone}>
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
          {/* Lit column behind the selected group (grouped charts). */}
          {grouped && selected !== null && (
            <rect
              className="lk-chart__band"
              x={selected * band + (band - Math.min(band, groupSpan + 16)) / 2}
              y={PAD_TOP - 8}
              width={Math.min(band, groupSpan + 16)}
              height={zeroY - PAD_TOP + 8}
              rx={8}
            />
          )}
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
              {seriesList.map((s, k) => (
                <g key={k} data-tone={grouped ? s.tone : undefined}>
                  <AnimatePresence>
                    {rows.map((r, i) => {
                      const v = r.vals[k]!;
                      if (v === null || (side === "pos") !== v >= 0) return null;
                      const pos = side === "pos";
                      const h = Math.max(Math.abs(y(v) - zeroY), v === 0 ? 0 : 1.5);
                      const dim = selected !== null && selected !== i;
                      return (
                        <motion.rect
                          key={r.key ?? i}
                          className="lk-chart__bar"
                          width={barW}
                          rx={radius}
                          initial={reduced ? false : { x: barX(i, k), y: zeroY - (pos ? 0 : radius), height: radius, opacity: 1 }}
                          animate={{
                            x: barX(i, k),
                            y: pos ? zeroY - h : zeroY - radius,
                            height: h + radius,
                            opacity: dim ? 0.32 : 1,
                          }}
                          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.18 } }}
                          transition={{ x: slide, y: transition(i), height: transition(i), opacity: { duration: 0.18 } }}
                        />
                      );
                    })}
                  </AnimatePresence>
                </g>
              ))}
            </g>
          ))}
          {rows.map((r, i) =>
            i % labelStep === 0 || i === rows.length - 1 ? (
              <text
                key={r.key ?? i}
                x={colCenter(i)}
                y={height - 8}
                textAnchor="middle"
                className="lk-chart__axis"
                data-selected={selected === i || undefined}
              >
                {r.label.length > 6 && band < 60 ? r.label.slice(0, 3) : r.label}
              </text>
            ) : null,
          )}
        </svg>
        {sel && !grouped && (
          <div className="lk-chart__callout" style={calloutStyle} aria-hidden="true">
            <span className="lk-chart__callout-label">{sel.label}</span>
            <span className="lk-chart__callout-value">
              {sel.vals[0] === null ? "No data" : formatValue(sel.vals[0]!)}
              {unit && sel.vals[0] !== null && <small> {unit}</small>}
            </span>
          </div>
        )}
        {sel && grouped && (
          <div className="lk-chart__callout lk-chart__callout--list" style={{ ...calloutStyle, width: CALLOUT_W }} aria-hidden="true">
            <span className="lk-chart__callout-label">{sel.label}</span>
            {seriesList.map((s, k) => (
              <span key={k} className="lk-chart__callout-row" data-tone={s.tone}>
                <i className="lk-chart__swatch" />
                <span className="lk-chart__callout-name">{s.label}</span>
                <b>{sel.vals[k] === null ? "—" : formatValue(sel.vals[k]!)}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      {grouped && legend && (
        <ul className="lk-chart__legend" aria-hidden="true">
          {seriesList.map((s, k) => (
            <li key={k} data-tone={s.tone}>
              <i className="lk-chart__swatch" />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="lk-sr-only" aria-live="polite">{announce}</div>
      <table className="lk-sr-only">
        <caption>{title}</caption>
        {grouped && (
          <thead>
            <tr>
              <td />
              {seriesList.map((s, k) => (
                <th key={k} scope="col">{s.label}</th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key ?? i}>
              <th scope="row">{r.label}</th>
              {r.vals.map((v, k) => (
                <td key={k}>{v === null ? "No data" : `${formatValue(v)}${unit ? ` ${unit}` : ""}`}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
