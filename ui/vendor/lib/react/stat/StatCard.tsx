import { useEffect, useMemo, useRef, type HTMLAttributes, type ReactNode } from "react";
import { useInView, useMotionValue, useSpring, useTransform, motion } from "motion/react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import { Sparkline } from "./Sparkline";
import "./stat.css";
import "../charts/charts.css";

export interface StatCardProps extends HTMLAttributes<HTMLDivElement> {
  /** What the number is ("Revenue"). */
  label: ReactNode;
  /** null/undefined/NaN shows an em dash ("no data"), never a fake 0. */
  value: number | null | undefined;
  /** Intl.NumberFormat options: currency, percent, compact ("1.2M"), decimals… */
  format?: Intl.NumberFormatOptions;
  /** Defaults to the browser's locale (so 1,234.5 vs 1.234,5 is right everywhere). */
  locale?: string;
  /** Change vs previous period, in percent. */
  delta?: number | null;
  /** Some metrics are good when they go down (errors, churn, latency). */
  positiveIsGood?: boolean;
  /** Text after the change ("vs last week"). */
  deltaLabel?: string;
  /** Values for the sparkline; null leaves a gap. */
  trend?: Array<number | null | undefined>;
  /** Labels for trend points (dates), shown when scrubbing the trend. */
  trendLabels?: string[];
  /** Use the glass surface instead of a solid card. */
  glass?: boolean;
}

/** A number that counts up when it scrolls into view, with an optional delta and sparkline. */
export function StatCard({
  label,
  value,
  format,
  locale,
  delta,
  positiveIsGood = true,
  deltaLabel = "vs last period",
  trend,
  trendLabels,
  glass = false,
  className,
  ...rest
}: StatCardProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const valid = typeof value === "number" && Number.isFinite(value);

  const fmt = useMemo(() => new Intl.NumberFormat(locale, format), [locale, JSON.stringify(format)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Decimal places the final value shows; the counter must not show more than that mid-flight.
  // It also never shows more than the final value itself has (1280 counts in whole numbers,
  // not "1,280.609"). Percent formats multiply by 100, so the raw value carries two more decimals.
  const pct = format?.style === "percent" ? 2 : 0;
  const ownFrac = valid ? decimalsOf(value!) : 0;
  const maxFrac = Math.min((fmt.resolvedOptions().maximumFractionDigits ?? 0) + pct, Math.max(ownFrac, pct));

  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 70, damping: 20, mass: 1 });
  const text = useTransform(spring, (v) => {
    const f = Math.pow(10, maxFrac);
    return fmt.format(Math.round(v * f) / f);
  });

  useEffect(() => {
    if (!valid) return;
    if (reduced) {
      spring.jump(value!);
      return;
    }
    if (inView) mv.set(value!);
  }, [value, valid, inView, reduced, mv, spring]);

  const final = valid ? fmt.format(value!) : "—";
  const hasDelta = typeof delta === "number" && Number.isFinite(delta);
  const good = hasDelta && (delta! === 0 ? null : (delta! > 0) === positiveIsGood);
  const deltaTone: Tone | undefined = !hasDelta || good === null ? "gray" : good ? "green" : "red";
  const deltaText = hasDelta
    ? `${delta! > 0 ? "+" : delta! < 0 ? "−" : ""}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Math.abs(delta!))}%`
    : null;
  const deltaSpoken = hasDelta
    ? `${delta! > 0 ? "up" : delta! < 0 ? "down" : "unchanged"} ${Math.abs(delta!)} percent ${deltaLabel}`
    : "";

  return (
    <div ref={ref} className={cx("lk-stat", glass && "lk-glass", className)} {...rest}>
      <p className="lk-stat__label">{label}</p>
      <p className="lk-stat__value">
        {/* Screen readers get the final number once, not every frame of the count. */}
        <span className="lk-sr-only">{final}</span>
        {valid && !reduced ? <motion.span aria-hidden="true">{text}</motion.span> : <span aria-hidden="true">{final}</span>}
      </p>
      {hasDelta && (
        <p className="lk-stat__delta">
          <span className="lk-stat__pill" data-tone={deltaTone} aria-hidden="true">
            <svg viewBox="0 0 10 10" className="lk-stat__arrow" data-dir={delta! > 0 ? "up" : delta! < 0 ? "down" : "flat"}>
              {delta === 0 ? <circle cx="5" cy="5" r="2" fill="currentColor" /> : <path d="M5 1.5 9 7.5H1z" fill="currentColor" />}
            </svg>
            {deltaText}
          </span>
          <span className="lk-sr-only">{deltaSpoken}</span>
          <span className="lk-stat__delta-label" aria-hidden="true">{deltaLabel}</span>
        </p>
      )}
      {trend && (
        <Sparkline
          className="lk-stat__spark"
          data={trend}
          labels={trendLabels}
          height={56}
          interactive
          tone={deltaTone === "gray" ? "blue" : deltaTone}
          formatValue={(v) => fmt.format(v)}
        />
      )}
    </div>
  );
}

/** Number of decimal places in a finite number as written (1280 → 0, 0.9995 → 4). */
function decimalsOf(n: number): number {
  const s = String(n);
  const e = s.match(/e-(\d+)$/);
  if (e) return Number(e[1]) + (s.split("e")[0]!.split(".")[1]?.length ?? 0);
  return s.split(".")[1]?.length ?? 0;
}
