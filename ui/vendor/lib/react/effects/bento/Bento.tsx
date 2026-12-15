import { useId, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import { cx } from "../../utils";
import { useIsoLayoutEffect } from "../../hooks";
import { useReducedMotion } from "../../provider";
import "../effects.css";
import "./bento.css";

export interface BentoGridProps {
  children: ReactNode;
  /** Columns on wide containers. Default 3. Below 720 px wide it drops to 2, below 480 px to 1. */
  columns?: number;
  /** Minimum row height in px. Default 180. */
  rowHeight?: number;
  /** Gap in px. Default 14. */
  gap?: number;
  /** Element to render. Default "div". Use "ul" with cards as "li" for a list of features. */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
}

/**
 * A responsive bento layout. It responds to its own width (container queries),
 * not the window's, so it works in sidebars and previews: spans shrink on
 * narrower containers and every card is full width on phones.
 */
export function BentoGrid({ children, columns = 3, rowHeight = 180, gap = 14, as: Tag = "div", className, style, ...rest }: BentoGridProps) {
  return (
    <div className="lk-bento-wrap">
      <Tag className={cx("lk-bento", className)} style={{ "--lk-bento-cols": columns, "--lk-bento-row": `${rowHeight}px`, "--lk-bento-gap": `${gap}px`, ...style } as CSSProperties} {...rest}>
        {children}
      </Tag>
    </div>
  );
}

export interface BentoCardProps {
  /** Card title. */
  title: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  /** Small icon above the title. Decorative unless you give it a label. */
  icon?: ReactNode;
  /** Artwork layer behind the text (gradient, SVG, image). A scrim keeps the text at 4.5:1 over it. */
  background?: ReactNode;
  /** Extra content revealed on hover or keyboard focus (always shown on touch screens and with Reduce Motion). */
  detail?: ReactNode;
  /** Columns to span on wide layouts. Default 1. */
  colSpan?: 1 | 2 | 3 | 4;
  /** Rows to span. Default 1. */
  rowSpan?: 1 | 2 | 3;
  /** Make the whole card a link. The title becomes the link text; the card's area is its click target. */
  href?: string;
  /** Heading level of the title. Default 3. */
  headingLevel?: 2 | 3 | 4;
  /** Element to render. Default "article" ("li" inside a list grid). */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * One tile of a BentoGrid. Content is pinned to the bottom over an optional
 * artwork layer; the `detail` slides up into view on hover or focus. With
 * `href`, the title is a real link stretched over the card, so the card reads
 * as one link and other buttons inside still work.
 */
export function BentoCard({ title, description, icon, background, detail, colSpan = 1, rowSpan = 1, href, headingLevel = 3, as: Tag = "article", className, style, children }: BentoCardProps) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const H = `h${headingLevel}` as "h3";
  // The detail's height: the text block rests that far down (detail out of view) and lifts on hover.
  useIsoLayoutEffect(() => {
    const card = ref.current;
    const d = card?.querySelector<HTMLElement>(":scope > .lk-bento__body > .lk-bento__detail");
    if (!card || !d) return;
    const set = () => card.style.setProperty("--lk-bento-dh", `${d.offsetHeight + 10}px`);
    set();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(set);
    ro.observe(d);
    return () => ro.disconnect();
  }, [!!detail]);
  return (
    <Tag ref={ref} className={cx("lk-bento__card", className)} data-cols={colSpan} data-rows={rowSpan} data-link={href ? "" : undefined} data-detail={detail ? "" : undefined} data-still={reduced || undefined} style={style} aria-labelledby={Tag === "article" ? `${id}-t` : undefined}>
      {background && (
        <div className="lk-bento__art" aria-hidden="true">
          {background}
        </div>
      )}
      <div className="lk-bento__body">
        {icon && <div className="lk-bento__icon">{icon}</div>}
        <H className="lk-bento__title" id={`${id}-t`}>
          {href ? (
            <a className="lk-bento__link" href={href}>
              {title}
            </a>
          ) : (
            title
          )}
        </H>
        {description && <p className="lk-bento__desc">{description}</p>}
        {children}
        {detail && <div className="lk-bento__detail">{detail}</div>}
      </div>
    </Tag>
  );
}
