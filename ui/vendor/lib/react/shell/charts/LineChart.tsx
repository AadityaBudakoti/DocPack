import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { monotonePath, niceTicks, useWidth } from "../../charts/scale";
import { numberFormat } from "../internal";
import "../../charts/charts.css";
import "./charts.css";

export interface LineSeries {
  /** Unique id (used by the legend toggles). */
  id: string;
  /** Name in the legend, tooltip and data table. */
  label: string;
  /** One value per x label. null / undefined / NaN = missing: the line breaks there, never drops to 0. */
  data: Array<number | null | undefined>;
  /** Colour family. Default: blue, orange, teal, purple, pink, green in turn. */
  tone?: Tone;
}

export interface LineChartProps {
  /** Required: names the chart for screen readers and captions the data table. */
  title: string;
  /** X-axis labels (dates, months), one per data point. */
  labels: string[];
  series: LineSeries[];
  /** Fill a soft gradient under each line (the area variant). */
  area?: boolean;
  /** smooth (default): monotone curve that never overshoots the data. linear: straight segments. */
  curve?: "smooth" | "linear";
  /** Plot height in px (default 280). */
  height?: number;
  /** Full value text (tooltip, screen readers). Default: the locale's number format. */
  formatValue?: (v: number) => string;
  /** Short axis labels. Default: compact notation (12K). */
  formatAxis?: (v: number) => string;
  /** Locale for default number formats. */
  locale?: string;
  /** Spoken/visible description. Default: a one-line summary per series (start, end, high). */
  description?: string;
  /** Show the summary under the chart as visible text. */
  showDescription?: boolean;
  /** Ids of hidden series (controlled). */
  hidden?: string[];
  /** Initially hidden series when uncontrolled. */
  defaultHidden?: string[];
  /** Called when a legend toggle is pressed. */
  onHiddenChange?: (ids: string[]) => void;
  /** Selected x index (controlled), e.g. to sync with a table. */
  value?: number | null;
  /** Initial selected index when uncontrolled (default none). */
  defaultValue?: number | null;
  /** Called as the pointer or keyboard moves along the x axis (null when it leaves). */
  onValueChange?: (index: number | null) => void;
  /** Show the legend (default true when there are 2+ series). */
  legend?: boolean;
  className?: string;
  style?: CSSProperties;
}

const TONES: Tone[] = ["blue", "orange", "teal", "purple", "pink", "green", "indigo", "red"];
const AXIS_W = 46;
const PAD_TOP = 14;
const PAD_BOTTOM = 26;
const INSET = 10;

/** One distinct point symbol per series, so lines can be told apart without colour. */
export function SeriesSymbol({ index, x, y, r = 4, className }: { index: number; x: number; y: number; r?: number; className?: string }) {
  const k = index % 4;
  if (k === 0) return <circle className={className} cx={x} cy={y} r={r} />;
  if (k === 1) return <rect className={className} x={x - r * 0.9} y={y - r * 0.9} width={r * 1.8} height={r * 1.8} rx={1} />;
  if (k === 2) return <path className={className} d={`M${x},${y - r * 1.25}L${x + r * 1.25},${y}L${x},${y + r * 1.25}L${x - r * 1.25},${y}Z`} />;
  return <path className={className} d={`M${x},${y - r * 1.2}L${x + r * 1.15},${y + r * 0.8}L${x - r * 1.15},${y + r * 0.8}Z`} />;
}

export function LegendSwatch({ index, tone }: { index: number; tone: Tone }) {
  return (
    <svg className="lk-legend__sym" viewBox="0 0 16 16" data-tone={tone} aria-hidden="true">
      <line x1="1" x2="15" y1="8" y2="8" />
      <SeriesSymbol index={index} x={8} y={8} r={3.4} />
    </svg>
  );
}

/**
 * Line chart (and area chart) in the style of Apple's charts: several series, a crosshair with a tooltip
 * on hover, ← → reading point by point, gaps for missing data, and legend toggles. The data is always
 * available as a hidden table.
 */
export function LineChart({
  title,
  labels,
  series,
  area = false,
  curve = "smooth",
  height = 280,
  formatValue,
  formatAxis,
  locale,
  description,
  showDescription = false,
  hidden,
  defaultHidden = [],
  onHiddenChange,
  value,
  defaultValue = null,
  onValueChange,
  legend,
  className,
  style,
}: LineChartProps) {
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const width = useWidth(wrap);
  const uid = "lkl" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [off, setOff] = useControllableState(hidden, defaultHidden, onHiddenChange, "LineChart");
  const [sel, setSel] = useControllableState<number | null>(value, defaultValue, onValueChange, "LineChart");
  const [announce, setAnnounce] = useState("");
  const fmt = useMemo(() => formatValue ?? ((v: number) => numberFormat(locale).format(v)), [formatValue, locale]);
  const axisFmt = useMemo(() => formatAxis ?? ((v: number) => numberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(v)), [formatAxis, locale]);

  const n = labels.length;
  const all = useMemo(
    () =>
      series.map((s, i) => ({
        ...s,
        index: i,
        tone: s.tone ?? TONES[i % TONES.length]!,
        clean: Array.from({ length: n }, (_, k) => {
          const v = s.data[k];
          return typeof v === "number" && Number.isFinite(v) ? v : null;
        }),
      })),
    [series, n],
  );
  const shown = all.filter((s) => !off.includes(s.id));
  const vals = shown.flatMap((s) => s.clean.filter((v): v is number => v !== null));
  const ticks = niceTicks(vals.length ? Math.min(...vals) : 0, vals.length ? Math.max(...vals) : 1, height < 200 ? 3 : 4);
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;
  const plotW = Math.max(60, width - AXIS_W);
  const plotH = Math.max(40, height - PAD_TOP - PAD_BOTTOM);
  const x = (i: number) => (n <= 1 ? plotW / 2 : INSET + (i / (n - 1)) * (plotW - INSET * 2));
  const y = (v: number) => PAD_TOP + ((hi - v) / (hi - lo || 1)) * plotH;
  const base = y(Math.max(lo, Math.min(0, hi)));
  const step = n > 1 ? (plotW - INSET * 2) / (n - 1) : plotW;
  const labelEvery = Math.max(1, Math.ceil(44 / step));

  const paths = useMemo(
    () =>
      shown.map((s) => {
        const segs: Array<Array<[number, number]>> = [];
        let cur: Array<[number, number]> = [];
        s.clean.forEach((v, i) => {
          if (v === null) {
            if (cur.length) segs.push(cur);
            cur = [];
          } else cur.push([x(i), y(v)]);
        });
        if (cur.length) segs.push(cur);
        const line = (pts: Array<[number, number]>) =>
          pts.length === 1 ? "" : curve === "smooth" ? monotonePath(pts) : pts.map((p, k) => `${k ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");
        return {
          s,
          lines: segs.map(line).filter(Boolean),
          singles: segs.filter((g) => g.length === 1).map((g) => g[0]!),
          areas: segs.filter((g) => g.length > 1).map((g) => `${line(g)}L${g[g.length - 1]![0].toFixed(2)},${base.toFixed(2)}L${g[0]![0].toFixed(2)},${base.toFixed(2)}Z`),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown.map((s) => s.id).join(), width, height, lo, hi, curve, all],
  );

  const speak = (i: number) => {
    const parts = shown.map((s) => `${s.label} ${s.clean[i] === null ? "no data" : fmt(s.clean[i]!)}`);
    setAnnounce(`${labels[i] ?? ""}: ${parts.join(", ") || "no series shown"}`);
  };
  const move = (i: number | null, spoken = false) => {
    setSel(i);
    if (spoken && i !== null) speak(i);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!n) return;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = sel === null ? 0 : Math.min(n - 1, sel + 1);
    else if (e.key === "ArrowLeft") next = sel === null ? n - 1 : Math.max(0, sel - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") {
      move(null);
      return;
    } else return;
    e.preventDefault();
    move(next, true);
  };
  const fromPointer = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r || !n) return null;
    const px = clientX - r.left;
    const i = Math.round(((px - INSET) / (plotW - INSET * 2)) * (n - 1));
    return px > plotW + 4 ? null : Math.max(0, Math.min(n - 1, n <= 1 ? 0 : i));
  };

  const summary = useMemo(() => {
    if (description) return description;
    if (!series.length || !n) return "No data.";
    return all
      .map((s) => {
        const known = s.clean.map((v, i) => [v, i] as const).filter((p): p is readonly [number, number] => p[0] !== null);
        if (!known.length) return `${s.label}: no data.`;
        const first = known[0]!;
        const last = known[known.length - 1]!;
        const peak = known.reduce((a, b) => (b[0] > a[0] ? b : a));
        return `${s.label}: ${fmt(first[0])} in ${labels[first[1]]} to ${fmt(last[0])} in ${labels[last[1]]}, highest ${fmt(peak[0])} in ${labels[peak[1]]}.`;
      })
      .join(" ");
  }, [description, all, labels, fmt, series.length, n]);

  const showLegend = legend ?? series.length > 1;
  const tipX = sel !== null ? x(sel) : 0;
  const tipLeft = sel !== null && tipX > plotW * 0.6;

  const toggle = (id: string) => setOff(off.includes(id) ? off.filter((x) => x !== id) : [...off, id]);

  let tooltip: ReactNode = null;
  if (sel !== null && labels[sel] !== undefined) {
    tooltip = (
      <div className="lk-lchart__tip" data-side={tipLeft ? "left" : "right"} style={{ transform: `translateX(${tipX}px)` }} aria-hidden="true">
        <span className="lk-chart__callout-label">{labels[sel]}</span>
        {shown.length === 0 && <span className="lk-lchart__tiprow">No series shown</span>}
        {shown.map((s) => (
          <span key={s.id} className="lk-lchart__tiprow">
            <LegendSwatch index={s.index} tone={s.tone} />
            <span className="lk-lchart__tipname">{s.label}</span>
            <strong>{s.clean[sel] === null ? "No data" : fmt(s.clean[sel]!)}</strong>
          </span>
        ))}
      </div>
    );
  }

  return (
    <figure className={cx("lk-chart lk-lchart", className)} style={style}>
      <figcaption className="lk-sr-only">{title}</figcaption>
      {showLegend && (
        <div className="lk-legend" role="group" aria-label={`${title}: series`}>
          {all.map((s) => (
            <button key={s.id} type="button" className="lk-legend__item" aria-pressed={!off.includes(s.id)} onClick={() => toggle(s.id)} data-tone={s.tone}>
              <LegendSwatch index={s.index} tone={s.tone} />
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}
      <div
        ref={wrap}
        className="lk-chart__plot lk-focusable"
        style={{ height }}
        dir="ltr"
        tabIndex={0}
        role="group"
        aria-label={`${title}. Use left and right arrow keys to read values.`}
        aria-describedby={`${uid}-desc`}
        onKeyDown={onKey}
        onPointerMove={(e) => e.pointerType !== "touch" && move(fromPointer(e.clientX))}
        onPointerDown={(e) => move(fromPointer(e.clientX), true)}
        onPointerLeave={(e) => e.pointerType !== "touch" && move(defaultValue)}
        onBlur={() => move(defaultValue)}
      >
        <svg width={width} height={height} className="lk-chart__svg" aria-hidden="true">
          <defs>
            {shown.map((s) => (
              <linearGradient key={s.id} id={`${uid}-g-${s.index}`} x1="0" x2="0" y1="0" y2="1" data-tone={s.tone}>
                <stop offset="0%" className="lk-lchart__stop" stopOpacity={shown.length > 1 ? 0.18 : 0.28} />
                <stop offset="100%" className="lk-lchart__stop" stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1="0" x2={plotW} y1={y(t)} y2={y(t)} className={t === 0 ? "lk-chart__zero" : "lk-chart__grid"} />
              <text x={plotW + 8} y={y(t)} dy="0.35em" className="lk-chart__axis">
                {axisFmt(t)}
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              (i === n - 1 && i % labelEvery !== 0 && n - 1 - (n - 1 - ((n - 1) % labelEvery)) < labelEvery / 2) ? null : (
                <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="lk-chart__axis" data-selected={sel === i || undefined}>
                  {l}
                </text>
              )
            ) : null,
          )}
          {area &&
            paths.map(({ s, areas }) => (
              <g key={`a-${s.id}`} data-tone={s.tone}>
                {areas.map((d, k) => (
                  <motion.path
                    key={k}
                    d={d}
                    fill={`url(#${uid}-g-${s.index})`}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : 0.2 }}
                  />
                ))}
              </g>
            ))}
          {paths.map(({ s, lines, singles }) => (
            <g key={s.id} data-tone={s.tone} className="lk-lchart__series">
              {lines.map((d, k) => (
                <motion.path
                  key={k}
                  d={d}
                  className="lk-lchart__line"
                  initial={reduced ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: reduced ? 0 : 0.9, ease: [0.32, 0.72, 0, 1] }}
                />
              ))}
              {singles.map(([px, py], k) => (
                <SeriesSymbol key={`s${k}`} index={s.index} x={px} y={py} r={3} className="lk-lchart__dot" />
              ))}
            </g>
          ))}
          {sel !== null && (
            <g>
              <line className="lk-lchart__cross" x1={tipX} x2={tipX} y1={PAD_TOP - 6} y2={PAD_TOP + plotH} />
              {shown.map((s) =>
                s.clean[sel] === null ? null : (
                  <g key={s.id} data-tone={s.tone}>
                    <SeriesSymbol index={s.index} x={tipX} y={y(s.clean[sel]!)} r={4.5} className="lk-lchart__focus" />
                  </g>
                ),
              )}
            </g>
          )}
        </svg>
        {tooltip}
      </div>
      <p id={`${uid}-desc`} className={showDescription ? "lk-lchart__desc" : "lk-sr-only"}>
        {summary}
      </p>
      <div className="lk-sr-only" aria-live="polite">
        {announce}
      </div>
      <table className="lk-sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <td />
            {all.map((s) => (
              <th key={s.id} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={i}>
              <th scope="row">{l}</th>
              {all.map((s) => (
                <td key={s.id}>{s.clean[i] === null ? "No data" : fmt(s.clean[i]!)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
