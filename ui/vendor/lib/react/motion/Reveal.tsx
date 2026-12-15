import { Children, cloneElement, isValidElement, useRef, useState, type CSSProperties, type ElementType, type ReactElement, type ReactNode } from "react";
import { useReducedMotion } from "../provider";
import { useIsoLayoutEffect } from "../hooks";
import { cx } from "../utils";
import "./motion.css";

export interface RevealProps {
  /** Content to reveal when it scrolls into view. */
  children: ReactNode;
  /** Element to render. Default div. */
  as?: ElementType;
  /** How far it rises while fading in, in px. Default 14. 0 = fade only. */
  y?: number;
  /** Start scaled down slightly (0.98) for a softer "settle". Default false. */
  scale?: boolean;
  /** Delay before this item starts, in ms. */
  delay?: number;
  /** Duration in ms. Default 520. */
  duration?: number;
  /** Animate only the first time it enters (default) or every time. */
  once?: boolean;
  /** How much must be visible before it plays (0–1). Default 0.12. */
  threshold?: number;
  /** Also animate when already on screen at mount (page changes, lists that just loaded). Default false. */
  appear?: boolean;
  /** Extra class on the root element. */
  className?: string;
  /** Inline styles for the root element. */
  style?: CSSProperties;
  /** Id on the wrapper, e.g. for scroll-spy links. */
  id?: string;
}

/**
 * Fades and lifts its content in as it scrolls into view. Pure CSS once
 * triggered (no per-frame JS). Content is visible from the start for server
 * rendering, no-JS and Reduce Motion: the hidden state is only applied after
 * mount, and only for content that's still below the fold.
 */
export function Reveal({ children, as: Tag = "div", y = 14, scale = false, delay = 0, duration = 520, once = true, threshold = 0.12, appear = false, className, style, id }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [state, setState] = useState<"static" | "hidden" | "shown">("static");
  // Layout effect: the hidden state is applied before the first paint, so nothing flashes.
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced || typeof IntersectionObserver === "undefined") return;
    const r = el.getBoundingClientRect();
    const onScreen = r.top < window.innerHeight && r.bottom > 0;
    if (onScreen && !appear) return; // already visible: leave it alone
    setState("hidden");
    if (onScreen) {
      const raf = requestAnimationFrame(() => setState("shown"));
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setState("shown");
          if (once) io.disconnect();
        } else if (!once) setState("hidden");
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, once, threshold, appear]);
  return (
    <Tag
      ref={ref}
      id={id}
      className={cx("lk-reveal", className)}
      data-state={state}
      style={{ "--lk-reveal-y": `${y}px`, "--lk-reveal-scale": scale ? 0.98 : 1, "--lk-reveal-delay": `${delay}ms`, "--lk-reveal-dur": `${duration}ms`, ...style } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

export interface StaggerProps {
  /** Items revealed one after another. */
  children: ReactNode;
  /** Gap between each child's start, in ms. Default 50. Capped so long lists don't drag. */
  step?: number;
  /** Max total delay in ms. Default 400. */
  max?: number;
}

/** Gives each direct <Reveal> child an increasing delay. */
export function Stagger({ children, step = 50, max = 400 }: StaggerProps) {
  let i = 0;
  return (
    <>
      {Children.map(children, (child) => {
        if (!isValidElement(child) || child.type !== Reveal) return child;
        const d = Math.min(max, i++ * step);
        return cloneElement(child as ReactElement<RevealProps>, { delay: ((child.props as RevealProps).delay ?? 0) + d });
      })}
    </>
  );
}
