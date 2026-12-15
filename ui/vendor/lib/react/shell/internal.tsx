/** Small helpers shared by the app-shell components (not exported from the package). */
import { useEffect, useRef, useState, type RefObject, type SVGProps } from "react";
import { useIsoLayoutEffect } from "../hooks";

export type Size = "sm" | "md" | "lg";

/**
 * Width of an element's content box, re-measured on resize. `null` until measured
 * (server render and the first client render), so callers pick their wide layout by default
 * and never touch `window` during render.
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [w, setW] = useState<number | null>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.round(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** Cached Intl.NumberFormat (creating one per cell is slow with 1,000 rows). */
const nfCache = new Map<string, Intl.NumberFormat>();
export function numberFormat(locale: string | undefined, opts: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${locale ?? ""}|${JSON.stringify(opts)}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, opts);
    nfCache.set(key, f);
  }
  return f;
}
const dfCache = new Map<string, Intl.DateTimeFormat>();
export function dateFormat(locale: string | undefined, opts: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${JSON.stringify(opts)}`;
  let f = dfCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    dfCache.set(key, f);
  }
  return f;
}

/** Text direction of an element ("rtl" | "ltr"); "ltr" without a DOM. */
export function dirOf(el: Element | null | undefined): "rtl" | "ltr" {
  if (!el || typeof getComputedStyle === "undefined") return "ltr";
  return getComputedStyle(el).direction === "rtl" ? "rtl" : "ltr";
}

/** Keeps the latest value of a callback in a ref (for listeners registered once). */
export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

/** True after the first client effect: lets a component render a server-safe first pass. */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export const FOCUSABLE =
  'a[href]:not([inert] *),button:not(:disabled),input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

/** The nearest focusable element after `el` in document order (or before it), for moving focus off something that disappears. */
export function neighbourFocusable(el: HTMLElement): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => !el.contains(x) && x.offsetParent !== null);
  const after = all.find((x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (after) return after;
  const before = all.filter((x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_PRECEDING);
  return before[before.length - 1] ?? null;
}

// ---------------------------------------------------------------------------
// Icons (original, stroke-based, 20×20 viewBox). Decorative: always aria-hidden.

type IconProps = SVGProps<SVGSVGElement>;
const base = (p: IconProps) => ({
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  focusable: "false" as const,
  ...p,
});
export const Icon = {
  chevronRight: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
    </svg>
  ),
  chevronDown: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m4.5 7.5 5.5 5.5 5.5-5.5" />
    </svg>
  ),
  chevronLeft: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m12.5 4.5-5.5 5.5 5.5 5.5" />
    </svg>
  ),
  chevronsLeft: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m10 4.5-5.5 5.5 5.5 5.5M15.5 4.5 10 10l5.5 5.5" />
    </svg>
  ),
  chevronsRight: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m10 4.5 5.5 5.5-5.5 5.5M4.5 4.5 10 10l-5.5 5.5" />
    </svg>
  ),
  close: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
    </svg>
  ),
  more: (p: IconProps = {}) => (
    <svg {...base({ ...p, fill: "currentColor", stroke: "none" })}>
      <circle cx="4.5" cy="10" r="1.6" />
      <circle cx="10" cy="10" r="1.6" />
      <circle cx="15.5" cy="10" r="1.6" />
    </svg>
  ),
  menu: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
    </svg>
  ),
  sidebar: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <rect x="2.5" y="3.5" width="15" height="13" rx="3" />
      <path d="M8 3.5v13" />
    </svg>
  ),
  info: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 9v5" />
      <circle cx="10" cy="6.3" r="0.6" fill="currentColor" />
    </svg>
  ),
  success: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="m6.8 10.2 2.2 2.2 4.3-4.6" />
    </svg>
  ),
  warning: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M8.6 3.4a1.6 1.6 0 0 1 2.8 0l6 10.6a1.6 1.6 0 0 1-1.4 2.4H4a1.6 1.6 0 0 1-1.4-2.4z" />
      <path d="M10 8v3.4" />
      <circle cx="10" cy="13.7" r="0.6" fill="currentColor" />
    </svg>
  ),
  error: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="m7.4 7.4 5.2 5.2M12.6 7.4l-5.2 5.2" />
    </svg>
  ),
  check: (p: IconProps = {}) => (
    <svg {...base({ strokeWidth: 2.2, ...p })}>
      <path d="m5 10.4 3.2 3.1L15 6.5" />
    </svg>
  ),
  sort: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="m6.5 8 3.5-3.5L13.5 8M6.5 12l3.5 3.5 3.5-3.5" />
    </svg>
  ),
  arrowUp: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" />
    </svg>
  ),
  columns: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
      <path d="M7.5 3.5v13M12.5 3.5v13" />
    </svg>
  ),
  densityCompact: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M3.5 4.5h13M3.5 8.2h13M3.5 11.8h13M3.5 15.5h13" />
    </svg>
  ),
  densityRegular: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M3.5 5h13M3.5 10h13M3.5 15h13" />
    </svg>
  ),
  densityRelaxed: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M3.5 6h13M3.5 14h13" />
    </svg>
  ),
  search: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <circle cx="8.7" cy="8.7" r="5.2" />
      <path d="m12.6 12.6 4 4" />
    </svg>
  ),
  inbox: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M3 11.5 5 4.5h10l2 7v4H3z" />
      <path d="M3 11.5h4l1 2h4l1-2h4" />
    </svg>
  ),
  offline: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M2.5 7.5a11 11 0 0 1 4-2.4M17.5 7.5A11 11 0 0 0 10 4.6M5 10.4a7 7 0 0 1 2.6-1.6M15 10.4a7 7 0 0 0-2.4-1.5M7.6 13.2a3.6 3.6 0 0 1 4.8 0" />
      <circle cx="10" cy="15.8" r="0.7" fill="currentColor" />
      <path d="m3 3 14 14" />
    </svg>
  ),
  lock: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <rect x="4.5" y="8.5" width="11" height="8.5" rx="2" />
      <path d="M7 8.5V6.5a3 3 0 0 1 6 0v2" />
    </svg>
  ),
  plus: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M10 4.5v11M4.5 10h11" />
    </svg>
  ),
  minus: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M4.5 10h11" />
    </svg>
  ),
  grip: (p: IconProps = {}) => (
    <svg {...base(p)}>
      <path d="M8 5v10M12 5v10" />
    </svg>
  ),
};
