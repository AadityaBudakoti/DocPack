import { useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion } from "motion/react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import { monotonePath, useWidth } from "../charts/scale";
import "../charts/charts.css";

export interface SparklineProps {
  /** Numbers in time order. null/NaN = missing (shown as a faint dashed bridge, never as 0). */
  data: Array<number | null | undefined>;
  /** Labels for each point (dates…), shown by the scrubber. */
  labels?: string[];
  /** Line colour. Default "blue". */
  tone?: Tone;
  /** Height in px. Default 32. */
  height?: number;
  /** Soft gradient under the line. */
  area?: boolean;
  /** Hover/touch scrubber with a value readout. */
  interactive?: boolean;
  /** Spoken summary. Default: "Trend: 120 to 210, up 75%". */
  label?: string;
  /** Formats values for the hover readout and screen readers. */
  formatValue?: (v: number) => string;
  /** Extra class on the root element. */
  className?: string;
  /** Inline styles for the root element. */
  style?: CSSProperties;
}

const PAD = 4;

export function Sparkline({
  data,
  labels,
  tone,
  height = 44,
  area = true,
  interactive = false,
  label,
  formatValue = (v) => v.toLocaleString(),
  className,
  style,
}: SparklineProps) {
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const width = useWidth(wrap, 200);
  const gid = "lkg" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const vals = data.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
    const known = vals.filter((v): v is number => v !== null);
    if (!known.length) return null;
    const min = Math.min(...known);
    const max = Math.max(...known);
    const span = max - min;
    const n = vals.length;
    const x = (i: number) => (n === 1 ? width / 2 : PAD + (i / (n - 1)) * (width - PAD * 2));
    // Flat data sits in the middle; otherwise leave headroom so the end dot isn't clipped.
    const y = (v: number) => (span === 0 ? height / 2 : PAD + 3 + ((max - v) / span) * (height - PAD * 2 - 6));
    const pts = vals.map((v, i) => (v === null ? null : ([x(i), y(v)] as [number, number])));

    // Solid segments between gaps, and dashed bridges across each gap.
    const segments: Array<Array<[number, number]>> = [];
    const bridges: Array<[[number, number], [number, number]]> = [];
    let cur: Array<[number, number]> = [];
    let lastPt: [number, number] | null = null;
    pts.forEach((p) => {
      if (!p) {
        if (cur.length) segments.push(cur);
        cur = [];
        return;
      }
      if (!cur.length && lastPt) bridges.push([lastPt, p]);
      cur.push(p);
      lastPt = p;
    });
    if (cur.length) segments.push(cur);

    const lines = segments.map((s) => (s.length === 1 ? `M${s[0]![0] - 1},${s[0]![1]}h2` : monotonePath(s)));
    // No area under a flat line: a solid band would read as "full" rather than "unchanged".
    const areas = span === 0 ? [] : segments
      .filter((s) => s.length > 1)
      .map((s) => `${monotonePath(s)}L${s[s.length - 1]![0]},${height}L${s[0]![0]},${height}Z`);
    const lastIdx = vals.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()!;
    return { vals, pts, lines, areas, bridges, last: pts[lastIdx]!, first: known[0]!, final: known[known.length - 1]!, x };
  }, [data, width, height]);

  if (!geo) {
    return (
      <div ref={wrap} className={cx("lk-spark", className)} style={{ ...style, height }} role="img" aria-label={label ?? "No data"} data-tone={tone}>
        <svg width={width} height={height} aria-hidden="true">
          <line x1={PAD} x2={width - PAD} y1={height / 2} y2={height / 2} className="lk-spark__bridge" />
        </svg>
      </div>
    );
  }

  const change = geo.first === 0 ? null : ((geo.final - geo.first) / Math.abs(geo.first)) * 100;
  const summary =
    label ??
    `Trend: ${formatValue(geo.first)} to ${formatValue(geo.final)}${
      change === null ? "" : `, ${change > 0 ? "up" : change < 0 ? "down" : "unchanged"}${change !== 0 ? ` ${Math.abs(change).toFixed(Math.abs(change) < 1 ? 1 : 0)}%` : ""}`
    }`;

  const nearest = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return null;
    const n = geo.vals.length;
    const i = n === 1 ? 0 : Math.round(((clientX - r.left - PAD) / (r.width - PAD * 2)) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  const hp = hover !== null ? geo.pts[hover] : null;
  const hv = hover !== null ? geo.vals[hover] : null;
  const draw = reduced ? { duration: 0 } : { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div
      ref={wrap}
      className={cx("lk-spark", interactive && "lk-spark--interactive", className)}
      style={{ ...style, height }}
      data-tone={tone}
      dir="ltr"
      role="img"
      aria-label={summary}
      onPointerMove={interactive ? (e) => setHover(nearest(e.clientX)) : undefined}
      onPointerDown={interactive ? (e) => setHover(nearest(e.clientX)) : undefined}
      onPointerLeave={interactive ? () => setHover(null) : undefined}
    >
      <svg width={width} height={height} aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {area &&
          geo.areas.map((d, i) => (
            <motion.path key={`a${i}`} d={d} fill={`url(#${gid})`} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: reduced ? 0 : 0.35 }} />
          ))}
        {geo.bridges.map(([a, b], i) => (
          <line key={`b${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="lk-spark__bridge" />
        ))}
        {geo.lines.map((d, i) => (
          <motion.path
            key={`l${i}`}
            d={d}
            className="lk-spark__line"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={draw}
          />
        ))}
        {hover === null && (
          <g className="lk-spark__end">
            <circle cx={geo.last[0]} cy={geo.last[1]} r="6" className="lk-spark__halo" />
            <circle cx={geo.last[0]} cy={geo.last[1]} r="3" className="lk-spark__dot" />
          </g>
        )}
        {hover !== null && (
          <g>
            <line x1={geo.x(hover)} x2={geo.x(hover)} y1={0} y2={height} className="lk-spark__rule" />
            {hp && <circle cx={hp[0]} cy={hp[1]} r="3.5" className="lk-spark__dot" />}
          </g>
        )}
      </svg>
      {interactive && hover !== null && (
        <div className="lk-spark__readout" style={{ left: Math.min(Math.max(geo.x(hover), 40), width - 40) }} aria-hidden="true">
          <strong>{hv === null || hv === undefined ? "No data" : formatValue(hv)}</strong>
          {labels?.[hover] && <span>{labels[hover]}</span>}
        </div>
      )}
    </div>
  );
}
