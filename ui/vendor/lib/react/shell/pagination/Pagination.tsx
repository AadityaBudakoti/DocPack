import { useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, numberFormat, useElementWidth, type Size } from "../internal";
import { Spinner } from "../spinner/Spinner";
import "./pagination.css";

/** Page numbers to show, with "gap" for an ellipsis. 1-based. */
export function pageRange(page: number, count: number, siblings = 1, boundaries = 1): Array<number | "gap"> {
  const total = boundaries * 2 + siblings * 2 + 3;
  if (count <= total) return Array.from({ length: count }, (_, i) => i + 1);
  const set = new Set<number>();
  for (let i = 1; i <= boundaries; i++) set.add(i);
  for (let i = count - boundaries + 1; i <= count; i++) set.add(i);
  // Keep the window the same width near the ends so the control doesn't change size.
  const lo = Math.max(boundaries + 1, Math.min(page - siblings, count - boundaries - siblings * 2 - 1));
  const hi = Math.min(count - boundaries, Math.max(page + siblings, boundaries + siblings * 2 + 2));
  for (let i = lo; i <= hi; i++) set.add(i);
  const sorted = [...set].sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && p - prev > 2) out.push("gap");
    out.push(p);
  });
  return out;
}

export interface PaginationProps extends Omit<HTMLAttributes<HTMLElement>, "defaultValue" | "onChange"> {
  /** Total number of items (rows, results). Pages = ceil(total / pageSize). */
  total: number;
  /** Current page, 1-based (controlled). */
  value?: number;
  /** Initial page when uncontrolled (default 1). */
  defaultValue?: number;
  /** Called with the new page. */
  onValueChange?: (page: number) => void;
  /** Items per page (controlled). */
  pageSize?: number;
  /** Initial items per page when uncontrolled (default 20). */
  defaultPageSize?: number;
  /** Called when the page-size select changes. The page is moved so the first visible item stays in view. */
  onPageSizeChange?: (size: number) => void;
  /** Choices for the page-size select. Empty array hides it (default [10, 20, 50, 100]). */
  pageSizeOptions?: number[];
  /** Page numbers either side of the current one (default 1). */
  siblings?: number;
  /** Page numbers kept at each end (default 1). */
  boundaries?: number;
  /** Show first/last page buttons (default true in the full variant). */
  showFirstLast?: boolean;
  /** Show "Showing 21–40 of 1,284" (default true). */
  showSummary?: boolean;
  /** Noun after the total ("results", "orders"). */
  itemLabel?: string;
  /** full: numbers with ellipses. compact: "Page 3 of 65" with arrows (phones). auto (default): compact when narrower than 560px. */
  variant?: "full" | "compact" | "auto";
  /** Locale for numbers (default: the browser's). */
  locale?: string;
  /** Accessible name of the navigation landmark (default "Pagination"). */
  label?: string;
  /** Disable every control (while loading). */
  disabled?: boolean;
  /** sm 28px, md 32px (default), lg 40px buttons. 44px on touch screens regardless. */
  size?: Size;
  className?: string;
}

/**
 * Page navigation: numbered pages with ellipses, first/last/previous/next, a page-size select and a
 * locale-formatted summary. Buttons at the ends stay focusable (aria-disabled), so focus never drops
 * to the page when you reach the last page.
 */
export function Pagination({
  total,
  value,
  defaultValue = 1,
  onValueChange,
  pageSize,
  defaultPageSize = 20,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50, 100],
  siblings = 1,
  boundaries = 1,
  showFirstLast = true,
  showSummary = true,
  itemLabel,
  variant = "auto",
  locale,
  label = "Pagination",
  disabled = false,
  size = "md",
  className,
  ...rest
}: PaginationProps) {
  const [size_, setSize] = useControllableState(pageSize, defaultPageSize, onPageSizeChange, "Pagination");
  const [page_, setPage] = useControllableState(value, defaultValue, onValueChange, "Pagination");
  const ps = Math.max(1, Math.floor(size_));
  const t = Math.max(0, Math.floor(total || 0));
  const count = Math.max(1, Math.ceil(t / ps));
  const page = Math.min(Math.max(1, Math.floor(page_) || 1), count);
  const ref = useRef<HTMLElement>(null);
  const width = useElementWidth(ref);
  const compact = variant === "compact" || (variant === "auto" && width !== null && width < 560);
  const id = useId();
  const [announce, setAnnounce] = useState("");
  const nf = numberFormat(locale);

  // A shrinking total (filters) can leave us past the end: report the clamped page.
  useEffect(() => {
    if (page_ !== page) setPage(page);
  }, [page_, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (p: number) => {
    if (disabled) return;
    const next = Math.min(Math.max(1, p), count);
    if (next === page) return;
    setPage(next);
    setAnnounce(`Page ${nf.format(next)} of ${nf.format(count)}`);
  };

  const from = t === 0 ? 0 : (page - 1) * ps + 1;
  const to = Math.min(t, page * ps);
  const noun = itemLabel ? ` ${itemLabel}` : "";
  const summary = t === 0 ? `No${noun || " items"}` : `Showing ${nf.format(from)}–${nf.format(to)} of ${nf.format(t)}${noun}`;

  const arrow = (key: string, icon: ReactNode, aria: string, target: number, off: boolean) => (
    <button
      key={key}
      type="button"
      className="lk-pag__btn lk-pag__btn--icon"
      aria-label={aria}
      aria-disabled={off || disabled || undefined}
      onClick={() => !off && go(target)}
      data-dir-icon=""
    >
      {icon}
    </button>
  );

  return (
    <nav ref={ref} className={cx("lk-pag", className)} aria-label={label} data-size={size} data-compact={compact || undefined} data-disabled={disabled || undefined} {...rest}>
      {showSummary && (
        <p className="lk-pag__summary" id={`${id}-sum`}>
          {summary}
        </p>
      )}
      <div className="lk-pag__controls">
        {!compact && showFirstLast && count > 2 && arrow("first", Icon.chevronsLeft(), "First page", 1, page === 1)}
        {arrow("prev", Icon.chevronLeft(), "Previous page", page - 1, page === 1)}
        {compact ? (
          <span className="lk-pag__compact" aria-current="page">
            Page {nf.format(page)} of {nf.format(count)}
          </span>
        ) : (
          <ul className="lk-pag__pages">
            {pageRange(page, count, siblings, boundaries).map((p, i) =>
              p === "gap" ? (
                <li key={`g${i}`} className="lk-pag__gap" aria-hidden="true">
                  …
                </li>
              ) : (
                <li key={p}>
                  <button
                    type="button"
                    className="lk-pag__btn"
                    aria-label={`Page ${nf.format(p)}${p === count ? ", last page" : ""}`}
                    aria-current={p === page ? "page" : undefined}
                    aria-disabled={disabled || undefined}
                    onClick={() => go(p)}
                  >
                    {nf.format(p)}
                  </button>
                </li>
              ),
            )}
          </ul>
        )}
        {arrow("next", Icon.chevronRight(), "Next page", page + 1, page === count)}
        {!compact && showFirstLast && count > 2 && arrow("last", Icon.chevronsRight(), "Last page", count, page === count)}
      </div>
      {pageSizeOptions.length > 0 && (
        <label className="lk-pag__size">
          <span>{compact ? "Per page" : "Rows per page"}</span>
          <select
            value={ps}
            disabled={disabled}
            onChange={(e) => {
              const next = Number(e.target.value);
              const first = (page - 1) * ps; // keep the first visible item on screen
              setSize(next);
              const np = Math.floor(first / next) + 1;
              if (np !== page) setPage(np);
            }}
          >
            {(pageSizeOptions.includes(ps) ? pageSizeOptions : [...pageSizeOptions, ps].sort((a, b) => a - b)).map((o) => (
              <option key={o} value={o}>
                {nf.format(o)}
              </option>
            ))}
          </select>
        </label>
      )}
      <span className="lk-sr-only" aria-live="polite">
        {announce}
      </span>
    </nav>
  );
}

export interface LoadMoreProps extends Omit<HTMLAttributes<HTMLDivElement>, "onClick"> {
  /** Called when the button is pressed. */
  onLoadMore: () => void;
  /** Items currently shown. */
  loaded: number;
  /** Total items available. When `loaded >= total` the button is replaced by an "all loaded" line. */
  total: number;
  /** How many the next press adds (default 20); the button says "Show 20 more". */
  step?: number;
  /** Show a spinner and block presses while the next batch loads. */
  loading?: boolean;
  /** Noun for the counts ("results", "comments"). */
  itemLabel?: string;
  /** Locale for numbers. */
  locale?: string;
  /** Disable the button. */
  disabled?: boolean;
  /** sm, md (default), lg. */
  size?: Size;
  className?: string;
}

/**
 * "Show more" button for feeds and long lists, with the remaining count. After loading, screen readers
 * hear how many were added; move focus to the first new item yourself if it should be read next.
 */
export function LoadMore({ onLoadMore, loaded, total, step = 20, loading = false, itemLabel = "items", locale, disabled, size = "md", className, ...rest }: LoadMoreProps) {
  const nf = numberFormat(locale);
  const remaining = Math.max(0, total - loaded);
  const next = Math.min(step, remaining);
  const prev = useRef(loaded);
  const [announce, setAnnounce] = useState("");
  useEffect(() => {
    if (loaded > prev.current) setAnnounce(`${nf.format(loaded - prev.current)} more ${itemLabel} loaded. Showing ${nf.format(loaded)} of ${nf.format(total)}.`);
    prev.current = loaded;
  }, [loaded, total, itemLabel, nf]);
  return (
    <div className={cx("lk-loadmore", className)} data-size={size} {...rest}>
      {remaining > 0 ? (
        <>
          <button type="button" className="lk-loadmore__btn" onClick={() => !loading && onLoadMore()} disabled={disabled} aria-busy={loading || undefined} aria-describedby={undefined}>
            {loading ? <Spinner size="sm" decorative /> : null}
            <span>{loading ? "Loading…" : `Show ${nf.format(next)} more`}</span>
          </button>
          <span className="lk-loadmore__count">
            Showing {nf.format(loaded)} of {nf.format(total)} {itemLabel} · {nf.format(remaining)} remaining
          </span>
        </>
      ) : (
        <span className="lk-loadmore__done">
          {total === 0 ? `No ${itemLabel}` : `You’ve seen all ${nf.format(total)} ${itemLabel}`}
        </span>
      )}
      <span className="lk-sr-only" role="status">
        {announce}
      </span>
    </div>
  );
}
