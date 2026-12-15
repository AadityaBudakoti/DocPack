import { useEffect, useRef, type CSSProperties } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./motion.css";

export interface AnimatedNumberProps {
  value: number;
  /** Turns the in-between number into text. Called every frame, so keep it cheap. */
  format?: (v: number) => string;
  /** Count up from `from` when first shown. Default false: the first value just appears. */
  animateOnMount?: boolean;
  /** Start of the first count when `animateOnMount`. Default 0. */
  from?: number;
  /** Spring stiffness; lower is slower. Default 140. */
  stiffness?: number;
  className?: string;
  style?: CSSProperties;
}

const defaultFormat = (v: number) => Math.round(v).toLocaleString();

/**
 * A number that glides to each new value instead of jumping. Screen readers get the
 * final text only, never the frames in between. With Reduce Motion it just updates.
 */
export function AnimatedNumber({
  value,
  format = defaultFormat,
  animateOnMount = false,
  from = 0,
  stiffness = 140,
  className,
  style,
}: AnimatedNumberProps) {
  const reduced = useReducedMotion();
  const safe = Number.isFinite(value) ? value : 0;
  const fmt = useRef(format);
  fmt.current = format;

  const target = useMotionValue(animateOnMount && !reduced ? from : safe);
  const spring = useSpring(target, { stiffness, damping: 26, mass: 1, restDelta: 0.001 });
  const text = useTransform(spring, (v) => fmt.current(v));

  useEffect(() => {
    if (reduced) {
      target.jump(safe);
      spring.jump(safe);
    } else {
      target.set(safe);
    }
  }, [safe, reduced, target, spring]);

  const final = format(safe);
  return (
    <span className={cx("lk-anum", className)} style={style}>
      <span className="lk-sr-only">{final}</span>
      {reduced ? <span aria-hidden="true">{final}</span> : <motion.span aria-hidden="true">{text}</motion.span>}
    </span>
  );
}
