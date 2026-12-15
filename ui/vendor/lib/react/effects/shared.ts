import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { useReducedMotion } from "../provider";

/**
 * How strong an effect is. Every effect defaults to "subtle"; "medium" and
 * "strong" raise opacity, size or travel, never speed.
 */
export type Intensity = "subtle" | "medium" | "strong";

/** Multiplier for an intensity (subtle 1, medium 1.6, strong 2.3). */
export const intensityScale = (i: Intensity | undefined) => (i === "strong" ? 2.3 : i === "medium" ? 1.6 : 1);

const subscribeVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

/** True while the browser tab is visible. Always true on the server. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => true,
  );
}

export interface InViewportOptions {
  /** Grow (positive px) or shrink the viewport used for the check. Default "80px". */
  rootMargin?: string;
  /** Scroll container to observe against. Default: the viewport. */
  root?: RefObject<Element | null>;
}

/**
 * True while the element is on screen (or near it). False on the server and
 * until the first observation, so off-screen work never starts by accident.
 * Without IntersectionObserver it reports true.
 */
export function useInViewport(ref: RefObject<Element | null>, { rootMargin = "80px", root }: InViewportOptions = {}): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { rootMargin, root: root?.current ?? null });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin, root]);
  return inView;
}

/**
 * Whether a decorative animation should be running right now: on screen, tab
 * visible, motion not reduced and not paused by the caller. Use it to stop
 * timers and requestAnimationFrame loops, or to set `data-paused` for CSS.
 */
export function useShouldAnimate(ref: RefObject<Element | null>, { paused = false, rootMargin, root }: InViewportOptions & { paused?: boolean } = {}): boolean {
  const reduced = useReducedMotion();
  const inView = useInViewport(ref, { rootMargin, root });
  const visible = usePageVisible();
  return inView && visible && !reduced && !paused;
}

/** Split text into user-perceived characters (keeps emoji and Indic conjuncts whole). */
export function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  return Array.from(text);
}

/** Deterministic 0–1 pseudo random from an integer seed: same on server and client. */
export function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Read the text direction at an element (inherits from the closest dir attribute). */
export function isRtl(el: Element | null): boolean {
  if (!el) return false;
  return getComputedStyle(el).direction === "rtl";
}

/** Elements Tab can reach inside a container. */
export function tabbables(root: HTMLElement): HTMLElement[] {
  const sel = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);
}
