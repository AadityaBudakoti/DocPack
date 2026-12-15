import { useEffect, useMemo, useRef, type CSSProperties, type ElementType } from "react";
import { animate, useInView, useMotionValue, useTransform, motion } from "motion/react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "../effects.css";
import "./number-ticker.css";

export interface NumberTickerProps {
  /** The number to count to. null/undefined/NaN shows an em dash, never a fake 0. */
  value: number | null | undefined;
  /** Where counting starts the first time. Default 0. Later changes count from the current number. */
  from?: number;
  /** Intl.NumberFormat options: currency, percent, compact ("1.2K"), decimals… */
  format?: Intl.NumberFormatOptions;
  /** Locale for formatting. Default: the browser's (so 1,234.5 vs 1.234,5 is right everywhere). */
  locale?: string;
  /** Length of the count, in ms. Default 1400. */
  duration?: number;
  /** Delay after it comes into view, in ms. Default 0. */
  delay?: number;
  /** Text before / after the number (e.g. "+"). Read by screen readers too. */
  prefix?: string;
  suffix?: string;
  /** Element to render. Default "span". */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/** Formats `v` with no more decimals than the final value shows, so the count never flickers extra digits. */
export function useNumberFormat(locale: string | undefined, format: Intl.NumberFormatOptions | undefined) {
  const key = JSON.stringify(format ?? {});
  return useMemo(() => {
    const fmt = new Intl.NumberFormat(locale, format);
    const maxFrac = fmt.resolvedOptions().maximumFractionDigits ?? 0;
    // Percent formats multiply by 100, so the raw value carries two more decimals.
    const f = Math.pow(10, maxFrac + (format?.style === "percent" ? 2 : 0));
    return { fmt, at: (v: number) => fmt.format(Math.round(v * f) / f) };
  }, [locale, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * A number that counts up (or down) to its value when it scrolls into view,
 * with an ease-out that settles gently. Locale formatted with equal-width
 * digits so it doesn't wobble. Screen readers get only the final value; Reduce
 * Motion shows it straight away. Same formatting rules as StatCard.
 */
export function NumberTicker({ value, from = 0, format, locale, duration = 1400, delay = 0, prefix = "", suffix = "", as: Tag = "span", className, style }: NumberTickerProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20px" });
  const valid = typeof value === "number" && Number.isFinite(value);
  const { at } = useNumberFormat(locale, format);
  const mv = useMotionValue(from);
  const text = useTransform(mv, (v) => at(v));

  useEffect(() => {
    if (!valid) return;
    if (reduced) {
      mv.jump(value!);
      return;
    }
    if (!inView) return;
    const c = animate(mv, value!, { duration: duration / 1000, delay: delay / 1000, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [value, valid, inView, reduced, duration, delay, mv]);

  const final = valid ? at(value!) : "—";
  return (
    <Tag ref={ref} className={cx("lk-ticker", className)} style={style}>
      <span className="lk-sr-only">{`${prefix}${final}${suffix}`}</span>
      <span aria-hidden="true">
        {prefix}
        {valid && !reduced ? <motion.span>{text}</motion.span> : final}
        {suffix}
      </span>
    </Tag>
  );
}
