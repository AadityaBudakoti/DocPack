import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./charts.css";

export interface DonutDatum {
  /** Part name. */
  label: string;
  /** Size of the part. Zero and missing (null) are listed at 0% but not drawn; negative and NaN are left out and noted for screen readers. */
  value: number | null | undefined;
  /** Colour family. Default: blue, orange, purple, teal, pink, green… in turn. */
  tone?: Tone;
  /** Stable identity so a segment animates to its new size when data changes, and the id used by `value`. Default: the label. */
  id?: string;
}

export interface DonutChartProps {
  /** The parts, in drawing order (clockwise from 12 o'clock). */
  data: DonutDatum[];
  /** Required: names the chart for screen readers and captions the data table. */
  title: string;
  /** Centre caption when nothing is selected. Default "Total". */
  centerLabel?: ReactNode;
  /** Centre value when nothing is selected. Default: the formatted total. */
  centerValue?: ReactNode;
  /** Full value text (centre, callouts, screen readers). */
  formatValue?: (v: number) => string;
  /** Unit spoken after values, e.g. "GB". */
  unit?: string;
  /** Locale for the default number and percent formats. Default: the browser's. */
  locale?: string;
  /** "donut" (default): a ring with the total in the middle. "pie": a full disc, no centre text. */
  variant?: "donut" | "pie";
  /** Outer diameter in px. Default 220. */
  size?: number;
  /** Ring thickness in px (donut only). Default 18. */
  thickness?: number;
  /** Visible gap between segments in px. Default 6. */
  gap?: number;
  /** Legend placement. Default "right" (falls under the ring on narrow containers). "side" = "right"; "none" = false. */
  legend?: "right" | "side" | "bottom" | "none" | false;
  /** Parts smaller than this share (0–1) are grouped into one "Other" part. Default 0 (no grouping). */
  minShare?: number;
  /** Most parts drawn before the smallest are grouped into "Other". Default: no limit. */
  maxSlices?: number;
  /** Name of the grouped part; the count is added, e.g. "Other (3)". Default "Other". */
  otherLabel?: string;
  /** Highlighted part by id (controlled). Use `null` for none. */
  value?: string | null;
  /** Part highlighted at rest (by id) when uncontrolled. */
  defaultValue?: string | null;
  /** Called with the highlighted part's id as the pointer or keyboard moves (null when it leaves). */
  onValueChange?: (id: string | null) => void;
  /** Index highlighted at rest. Same as `defaultValue`, by position. */
  defaultSelected?: number | null;
  /** Called with the highlighted index (or null). Same as `onValueChange`, by position. */
  onSelect?: (index: number | null) => void;
  /** Extra class on the root element. */
  className?: string;
  /** Inline styles for the root element. */
  style?: CSSProperties;
}

const TONES: Tone[] = ["blue", "orange", "purple", "teal", "pink", "green", "yellow", "indigo", "red"];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
// Missing (null/undefined) counts as zero; negative and NaN can't be a share at all.
const invalid = (v: unknown) => v != null && !(typeof v === "number" && Number.isFinite(v) && v >= 0);
type Part = { label: string; v: number; tone: Tone; key: string; members?: Array<{ label: string; v: number }> };

/**
 * Ring chart with separated, round-capped segments. Hover, tap or arrow keys pick a
 * segment: the others dim and the centre switches from the total to that segment's
 * name, value and share. Segments spring to new sizes when the data changes.
 */
export function DonutChart({
  data,
  title,
  centerLabel = "Total",
  centerValue,
  formatValue: formatProp,
  unit,
  locale,
  variant = "donut",
  size = 220,
  thickness = 18,
  gap = 6,
  legend: legendProp = "right",
  minShare = 0,
  maxSlices = Infinity,
  otherLabel = "Other",
  value: valueProp,
  defaultValue,
  onValueChange,
  defaultSelected: defaultSelectedProp = null,
  onSelect,
  className,
  style,
}: DonutChartProps) {
  const reduced = useReducedMotion();
  const ringRef = useRef<HTMLDivElement>(null);
  const pie = variant === "pie";
  const legend = legendProp === "side" ? "right" : legendProp === "none" ? false : legendProp;
  const formatValue = useMemo(() => formatProp ?? ((v: number) => v.toLocaleString(locale)), [formatProp, locale]);
  const [announce, setAnnounce] = useState("");

  const { items, excluded } = useMemo(() => {
    const seen = new Set<string>();
    // Colours follow each part's position in `data`, so a left-out part doesn't shift the others'.
    const all: Part[] = data.flatMap((d, i) => {
      if (invalid(d.value)) return [];
      let key = d.id ?? d.label ?? `${i}`;
      if (seen.has(key)) key = `${key}#${i}`; // two parts with the same label still need their own key
      seen.add(key);
      return [{ label: d.label, v: num(d.value), tone: d.tone ?? TONES[i % TONES.length]!, key }];
    });
    const excluded = data.filter((d) => invalid(d.value)).map((d) => d.label);
    const sum = all.reduce((n, d) => n + d.v, 0);
    if (sum <= 0 || (minShare <= 0 && !(all.filter((d) => d.v > 0).length > maxSlices))) return { items: all, excluded };
    const positive = all.filter((d) => d.v > 0);
    const keep = new Set(
      positive
        .filter((d) => d.v / sum >= minShare)
        .sort((a, b) => b.v - a.v)
        .slice(0, Math.max(1, maxSlices))
        .map((d) => d.key),
    );
    const rest = positive.filter((d) => !keep.has(d.key));
    // Grouping a single part into "Other" helps nobody: keep it as itself.
    if (rest.length <= 1) return { items: all, excluded };
    const kept = all.filter((d) => keep.has(d.key) || d.v === 0);
    const other: Part = { label: `${otherLabel} (${rest.length})`, v: rest.reduce((n, d) => n + d.v, 0), tone: "gray", key: "__other", members: rest.map((d) => ({ label: d.label, v: d.v })) };
    return { items: [...kept, other], excluded };
  }, [data, minShare, maxSlices, otherLabel]);

  // Selection: by id (value/defaultValue/onValueChange) or by index (defaultSelected/onSelect).
  const indexOfId = (id: string | null | undefined) => (id == null ? null : (() => { const i = items.findIndex((d) => d.key === id); return i < 0 ? null : i; })());
  const restIndex = defaultValue !== undefined ? indexOfId(defaultValue) : defaultSelectedProp;
  const [own, setOwn] = useState<number | null>(restIndex);
  const controlled = valueProp !== undefined;
  const selected = controlled ? indexOfId(valueProp) : own;
  const setSelected = (i: number | null) => { if (!controlled) setOwn(i); };
  const defaultSelected = restIndex;
  const total = items.reduce((n, d) => n + d.v, 0);
  const shown = items.filter((d) => d.v > 0).length;

  // A pie is a ring whose stroke fills the whole disc: radius size/4, stroke size/2, square ends.
  const band = pie ? size / 2 - 2 : thickness;
  const r = pie ? size / 4 - 1 : (size - thickness) / 2 - 3; // 3px so the hover swell stays inside the box
  const C = 2 * Math.PI * r;
  const c = size / 2;
  // Round caps add thickness/2 at each end, so trim them (plus the gap) from every arc. Pie ends are square.
  const trim = shown > 1 ? (pie ? Math.min(gap, 3) * 0.5 : thickness + gap) : 0;

  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const pctText = (v: number) => {
    const p = pct(v);
    if (p > 0 && p < 1) return `<${(0.01).toLocaleString(locale, { style: "percent" })}`;
    return (Math.round(p) / 100).toLocaleString(locale, { style: "percent" });
  };
  const spoken = (i: number) => {
    const d = items[i]!;
    return `${d.label}: ${formatValue(d.v)}${unit ? ` ${unit}` : ""}, ${pctText(d.v)}`;
  };

  // Segment geometry. Every non-zero part gets at least `minArc` of ring so a tiny share
  // shows as a dot in its own slot instead of hiding under its neighbour; larger parts give
  // up that room in proportion. Shares, the centre and the table always use real values.
  const minArc = shown > 1 ? trim + Math.max(2, (pie ? 6 : thickness) * 0.15) : 0;
  const arcs = (() => {
    const raw = items.map((d) => (total > 0 ? (d.v / total) * C : 0));
    if (shown <= 1 || minArc * shown >= C) return raw;
    const small = raw.map((a, i) => items[i]!.v > 0 && a < minArc);
    const fixed = small.reduce((n, sm) => n + (sm ? minArc : 0), 0);
    const bigTotal = raw.reduce((n, a, i) => n + (small[i] ? 0 : a), 0);
    const k = bigTotal > 0 ? (C - fixed) / bigTotal : 0;
    return raw.map((a, i) => (small[i] ? minArc : a * k));
  })();
  let acc = 0;
  const segs = items.map((d, i) => {
    const arc = arcs[i]!;
    const start = (acc / C) * 360;
    acc += arc;
    const len = d.v > 0 ? Math.max(0.001, arc - trim) : 0;
    return { start, len };
  });

  const select = (i: number | null, speak = false) => {
    if (i !== selected) {
      setSelected(i);
      onSelect?.(i);
      onValueChange?.(i === null ? null : items[i]!.key);
    }
    if (speak && i !== null) setAnnounce(spoken(i));
  };
  useEffect(() => setOwn(restIndex), [restIndex]);
  useEffect(() => {
    if (!controlled && own !== null && (own >= items.length || items[own]!.v === 0)) setOwn(null);
  }, [items, own, controlled]);

  const nonZero = items.map((d, i) => (d.v > 0 ? i : -1)).filter((i) => i >= 0);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!nonZero.length) return;
    const at = selected === null ? -1 : nonZero.indexOf(selected);
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = nonZero[at < 0 ? 0 : (at + 1) % nonZero.length]!;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = nonZero[at < 0 ? nonZero.length - 1 : (at - 1 + nonZero.length) % nonZero.length]!;
    else if (e.key === "Home") next = nonZero[0]!;
    else if (e.key === "End") next = nonZero[nonZero.length - 1]!;
    else if (e.key === "Escape") {
      select(null);
      return;
    } else return;
    e.preventDefault();
    select(next, true);
  };

  // Which segment is under the pointer? Only the ring band counts, not the hole.
  const fromPointer = (clientX: number, clientY: number): number | null => {
    const box = ringRef.current?.getBoundingClientRect();
    if (!box || total <= 0) return null;
    const scale = box.width / size;
    const dx = (clientX - box.left) / scale - c;
    const dy = (clientY - box.top) / scale - c;
    const dist = Math.hypot(dx, dy);
    if (dist < (pie ? 0 : r - band / 2 - 6) || dist > r + band / 2 + 6) return null;
    const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    for (let i = segs.length - 1; i >= 0; i--) if (items[i]!.v > 0 && deg >= segs[i]!.start) return i;
    return null;
  };

  const sel = selected !== null ? items[selected] : undefined;
  const spring = reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide };

  return (
    <figure className={cx("lk-donut", legend && `lk-donut--legend-${legend}`, pie && "lk-donut--pie", className)} style={style}>
      <figcaption className="lk-sr-only">{title}</figcaption>
      <div
        ref={ringRef}
        className="lk-donut__ring lk-focusable"
        style={{ width: size, height: size, ["--lk-donut-size" as string]: `${size}px`, ["--lk-donut-hole" as string]: `${Math.max(0, 2 * r - band - 16)}px` }}
        tabIndex={0}
        role="group"
        aria-label={`${title}. Use arrow keys to read each part.`}
        onKeyDown={onKey}
        onPointerMove={(e) => e.pointerType !== "touch" && select(fromPointer(e.clientX, e.clientY))}
        onPointerDown={(e) => select(fromPointer(e.clientX, e.clientY), true)}
        onPointerLeave={(e) => e.pointerType !== "touch" && select(defaultSelected)}
        onBlur={() => select(defaultSelected)}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="lk-donut__svg">
          <circle cx={c} cy={c} r={r} className="lk-donut__track" strokeWidth={band} />
          {items.map((d, i) => {
            const s = segs[i]!;
            const dim = selected !== null && selected !== i;
            const on = selected === i && !pie;
            return (
              <motion.circle
                key={d.key}
                cx={c}
                cy={c}
                r={r}
                data-tone={d.tone}
                className="lk-donut__seg"
                fill="none"
                strokeLinecap={pie ? "butt" : "round"}
                style={{ originX: "50%", originY: "50%" }}
                initial={
                  reduced
                    ? false
                    : { strokeDasharray: `0 ${C}`, rotate: s.start - 90 + (trim / 2 / C) * 360, opacity: 0, strokeWidth: band }
                }
                animate={{
                  strokeDasharray: `${s.len} ${C}`,
                  rotate: s.start - 90 + (trim / 2 / C) * 360,
                  opacity: d.v > 0 ? (dim ? 0.3 : 1) : 0,
                  strokeWidth: on ? band + 5 : band,
                }}
                transition={{
                  strokeDasharray: reduced ? { duration: 0 } : { ...spring, delay: Math.min(i * 0.06, 0.36) },
                  rotate: spring,
                  opacity: { duration: reduced ? 0 : 0.18 },
                  strokeWidth: spring,
                }}
              />
            );
          })}
        </svg>
        {!pie && <div className="lk-donut__center" aria-hidden="true">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={sel ? sel.key : "__total"}
              className="lk-donut__center-inner"
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4, transition: { duration: 0.12 } }}
              transition={{ duration: reduced ? 0 : 0.18 }}
            >
              <span className="lk-donut__label">{sel ? sel.label : centerLabel}</span>
              <span className="lk-donut__value">{sel ? formatValue(sel.v) : (centerValue ?? (total > 0 ? formatValue(total) : "—"))}</span>
              {sel && <span className="lk-donut__pct">{pctText(sel.v)}</span>}
            </motion.div>
          </AnimatePresence>
        </div>}
      </div>
      {legend && (
        <ul className="lk-donut__legend" aria-hidden="true">
          {items.map((d, i) => (
            <li
              key={d.key}
              data-tone={d.tone}
              data-active={selected === i || undefined}
              data-dim={(selected !== null && selected !== i) || undefined}
              data-zero={d.v === 0 || undefined}
              onPointerEnter={(e) => e.pointerType !== "touch" && d.v > 0 && select(i)}
              onPointerLeave={(e) => e.pointerType !== "touch" && select(defaultSelected)}
              onClick={() => d.v > 0 && select(selected === i ? null : i, true)}
            >
              <i className="lk-chart__swatch" />
              <span className="lk-donut__legend-label">{d.label}</span>
              <b>{formatValue(d.v)}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="lk-sr-only" aria-live="polite">{announce}</div>
      <table className="lk-sr-only">
        <caption>{title}</caption>
        <tbody>
          {items.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.members ? `${d.label}: ${d.members.map((m) => `${m.label} ${formatValue(m.v)}`).join(", ")}` : d.label}</th>
              <td>{`${formatValue(d.v)}${unit ? ` ${unit}` : ""}`}</td>
              <td>{pctText(d.v)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Total</th>
            <td>{`${formatValue(total)}${unit ? ` ${unit}` : ""}`}</td>
            <td>100%</td>
          </tr>
        </tbody>
      </table>
      {excluded.length > 0 && <p className="lk-sr-only">{`Not shown (negative or not a number): ${excluded.join(", ")}.`}</p>}
    </figure>
  );
}
