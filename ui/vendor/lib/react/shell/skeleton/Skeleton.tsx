import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "./skeleton.css";

type Len = number | string;
const px = (v: Len | undefined) => (typeof v === "number" ? `${v}px` : v);

export interface SkeletonProps extends HTMLAttributes<HTMLSpanElement> {
  /** text: one line at text height. circle: avatar. rect: image, chart or block. */
  shape?: "text" | "circle" | "rect";
  /** Width (px or any CSS length). Default 100% (text, rect) or the height (circle). */
  width?: Len;
  /** Height (px or CSS length). Default 1em line (text), 40px (circle), 120px (rect). */
  height?: Len;
  /** Corner radius override. */
  radius?: Len;
  /** Turn the shimmer off (it also stops by itself with Reduce Motion). */
  still?: boolean;
  className?: string;
}

/**
 * A grey placeholder in the shape of content that is loading. Always hidden from screen readers:
 * put `aria-busy="true"` on the region being loaded (or use `SkeletonGroup`) so they hear "busy"
 * once instead of a pile of empty shapes.
 */
export function Skeleton({ shape = "rect", width, height, radius, still, className, style, ...rest }: SkeletonProps) {
  const reduced = useReducedMotion();
  const h = height ?? (shape === "circle" ? 40 : shape === "text" ? undefined : 120);
  const w = width ?? (shape === "circle" ? h : undefined);
  return (
    <span
      aria-hidden="true"
      className={cx("lk-skel", className)}
      data-shape={shape}
      data-still={still || reduced || undefined}
      style={{ width: px(w), height: px(h), borderRadius: px(radius), ...style }}
      {...rest}
    />
  );
}

export interface SkeletonTextProps extends HTMLAttributes<HTMLSpanElement> {
  /** Number of lines (default 3). */
  lines?: number;
  /** Width of the last line, so the block reads as a paragraph (default "62%"). */
  lastLineWidth?: Len;
  /** Line height in px (default 16). */
  lineHeight?: number;
  /** Turn the shimmer off. */
  still?: boolean;
  className?: string;
}

/** A paragraph of placeholder lines. */
export function SkeletonText({ lines = 3, lastLineWidth = "62%", lineHeight = 16, still, className, ...rest }: SkeletonTextProps) {
  const n = Math.max(1, Math.floor(lines));
  return (
    <span className={cx("lk-skel-text", className)} aria-hidden="true" {...rest}>
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} shape="text" height={lineHeight * 0.7} still={still} width={i === n - 1 && n > 1 ? lastLineWidth : undefined} style={{ marginBlock: lineHeight * 0.15 }} />
      ))}
    </span>
  );
}

export interface SkeletonCircleProps extends Omit<SkeletonProps, "shape" | "width" | "height"> {
  /** Diameter in px (default 40). */
  size?: number;
}

/** Round placeholder for avatars and icons. */
export function SkeletonCircle({ size = 40, ...rest }: SkeletonCircleProps) {
  return <Skeleton shape="circle" width={size} height={size} {...rest} />;
}

export interface SkeletonCardProps extends HTMLAttributes<HTMLDivElement> {
  /** Show a media block on top (default true). */
  media?: boolean;
  /** Media height in px (default 140). */
  mediaHeight?: number;
  /** Show an avatar row (default false). */
  avatar?: boolean;
  /** Text lines under the title (default 2). */
  lines?: number;
  /** Turn the shimmer off. */
  still?: boolean;
  className?: string;
}

/** Placeholder in the shape of a `Card`. */
export function SkeletonCard({ media = true, mediaHeight = 140, avatar = false, lines = 2, still, className, ...rest }: SkeletonCardProps) {
  return (
    <div className={cx("lk-skel-card", className)} aria-hidden="true" {...rest}>
      {media && <Skeleton shape="rect" height={mediaHeight} radius={0} still={still} />}
      <div className="lk-skel-card__body">
        {avatar && (
          <div className="lk-skel-card__who">
            <SkeletonCircle size={32} still={still} />
            <Skeleton shape="text" width="40%" height={11} still={still} />
          </div>
        )}
        <Skeleton shape="text" width="70%" height={14} still={still} />
        <SkeletonText lines={lines} still={still} />
      </div>
    </div>
  );
}

export interface SkeletonGroupProps extends HTMLAttributes<HTMLDivElement> {
  /** True while loading: sets aria-busy and announces `label` once. When false, the children are the real content. */
  loading?: boolean;
  /** What screen readers hear while loading (default "Loading…"). */
  label?: string;
  /** Placeholder shapes shown while loading. */
  fallback?: ReactNode;
  /** The real content. */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/**
 * Wraps a region that loads: shows `fallback` skeletons with `aria-busy="true"` and one polite
 * "Loading…" message, then swaps in the content (and clears the busy state) when `loading` ends.
 */
export function SkeletonGroup({ loading = true, label = "Loading…", fallback, children, className, ...rest }: SkeletonGroupProps) {
  return (
    <div className={cx("lk-skel-group", className)} aria-busy={loading || undefined} {...rest}>
      <span className="lk-sr-only" role="status">
        {loading ? label : ""}
      </span>
      {loading ? fallback : children}
    </div>
  );
}
