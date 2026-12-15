import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { inertAttr } from "../inert";
import { useShouldAnimate } from "../shared";
import "../effects.css";
import "./marquee.css";

export interface MarqueeProps {
  /** The items: logos, quotes, chips. Rendered once for assistive tech; the repeats are aria-hidden and inert. */
  children: ReactNode;
  /** Scroll vertically instead of horizontally. Default false. */
  vertical?: boolean;
  /** Run the other way. Horizontal default moves toward the inline start (left in LTR, right in RTL). */
  reverse?: boolean;
  /** Speed in px per second. Default 36 (calm; long rows still read). */
  speed?: number;
  /** Space between items, and between the repeats, in px. Default 24. */
  gap?: number;
  /** Pause while the pointer is over it. Default true. Keyboard focus inside always pauses it. */
  pauseOnHover?: boolean;
  /** Stop it. It also stops off-screen and in a hidden tab. */
  paused?: boolean;
  /** Soft fade at the two ends. Default true. */
  fade?: boolean;
  /** Accessible name for the list of items, e.g. "Customers". */
  "aria-label"?: string;
  /** Element for the list of items. Default "ul" (children should be <li>). Use "div" for other content. */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/**
 * An endless, calm scroller for logos and testimonials. The real items are
 * rendered once; the visual repeats are aria-hidden and inert so screen
 * readers and Tab see each item once. Pauses on hover and while anything
 * inside has keyboard focus (then it becomes a normal scrollable row so the
 * focused item is in view). Reduce Motion: a static row you can scroll.
 * Direction follows RTL.
 */
export function Marquee({ children, vertical = false, reverse = false, speed = 36, gap = 24, pauseOnHover = true, paused = false, fade = true, as: Tag = "ul", className, style, ...rest }: MarqueeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const running = useShouldAnimate(ref, { paused });
  const [copies, setCopies] = useState(2);
  const [len, setLen] = useState(0);

  // Measure one group and the viewport: enough repeats to fill it, and a duration from the speed.
  useEffect(() => {
    const vp = ref.current;
    const g = group.current;
    if (!vp || !g || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const gl = vertical ? g.offsetHeight : g.offsetWidth;
      const vl = vertical ? vp.clientHeight : vp.clientWidth;
      if (!gl) return;
      setLen(gl + gap);
      setCopies(Math.max(2, Math.ceil(vl / (gl + gap)) + 1));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(vp);
    ro.observe(g);
    return () => ro.disconnect();
  }, [vertical, gap]);

  const dur = len ? len / Math.max(1, speed) : 30;
  return (
    <div
      ref={ref}
      className={cx("lk-marquee", className)}
      data-vertical={vertical || undefined}
      data-reverse={reverse || undefined}
      data-hover-pause={pauseOnHover || undefined}
      data-fade={fade || undefined}
      data-still={reduced || undefined}
      data-paused={!running || undefined}
      style={{ "--lk-mq-gap": `${gap}px`, "--lk-mq-dur": `${dur}s`, ...style } as CSSProperties}
    >
      <div className="lk-marquee__track">
        <Tag ref={group} className="lk-marquee__group" aria-label={rest["aria-label"]}>
          {children}
        </Tag>
        {!reduced &&
          Array.from({ length: copies - 1 }, (_, i) => (
            <Tag key={i} className="lk-marquee__group" aria-hidden="true" {...inertAttr()}>
              {children}
            </Tag>
          ))}
      </div>
    </div>
  );
}
