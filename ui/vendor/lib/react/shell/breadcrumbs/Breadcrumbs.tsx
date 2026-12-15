import { Fragment, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { DropdownMenu as DM } from "radix-ui";
import { cx } from "../../utils";
import { Icon, type Size } from "../internal";
import "../../primitives/menu.css";
import "./breadcrumbs.css";

export interface BreadcrumbItem {
  /** Visible text. Long labels are truncated with an ellipsis (full text in a tooltip and for screen readers). */
  label: string;
  /** Link target. The last item (current page) doesn't need one. */
  href?: string;
  /** Icon before the label (often a house for the first item). */
  icon?: ReactNode;
  /** Show only the icon; the label stays as the accessible name. */
  iconOnly?: boolean;
  /** Click handler for client-side routing (call `preventDefault` on the event to stop the link). */
  onClick?: (e: MouseEvent<HTMLElement>) => void;
}

export interface BreadcrumbsProps extends HTMLAttributes<HTMLElement> {
  /** Path from the root to the current page. The last item is the current page. */
  items: BreadcrumbItem[];
  /** Collapse middle items into a "…" menu when there are more than this (default 4). */
  maxItems?: number;
  /** Items kept before the "…" when collapsed (default 1). */
  itemsBefore?: number;
  /** Items kept after the "…" when collapsed, including the current page (default 2). */
  itemsAfter?: number;
  /** Separator between items. Default: a chevron that points the reading direction (flips in RTL). */
  separator?: ReactNode;
  /** Accessible name of the navigation landmark (default "Breadcrumb"). */
  label?: string;
  /** sm 13px, md 14px (default), lg 15px. */
  size?: Size;
  /** Accessible name of the "…" button (default "Show hidden pages"). */
  moreLabel?: string;
  className?: string;
}

/**
 * Where you are in a hierarchy. WAI-ARIA breadcrumb: a labelled nav with an ordered list; the
 * current page has aria-current="page"; separators are decorative.
 */
export function Breadcrumbs({ items, maxItems = 4, itemsBefore = 1, itemsAfter = 2, separator, label = "Breadcrumb", size = "md", moreLabel = "Show hidden pages", className, ...rest }: BreadcrumbsProps) {
  const n = items.length;
  const before = Math.max(1, itemsBefore);
  const after = Math.max(1, itemsAfter);
  const collapse = n > maxItems && n > before + after;
  const hidden = collapse ? items.slice(before, n - after) : [];
  type Slot = { kind: "item"; item: BreadcrumbItem; index: number } | { kind: "more" };
  const slots: Slot[] = collapse
    ? [...items.slice(0, before).map((item, i) => ({ kind: "item" as const, item, index: i })), { kind: "more" as const }, ...items.slice(n - after).map((item, i) => ({ kind: "item" as const, item, index: n - after + i }))]
    : items.map((item, i) => ({ kind: "item" as const, item, index: i }));
  const sep = (
    <span className="lk-crumbs__sep" aria-hidden="true">
      {separator ?? Icon.chevronRight()}
    </span>
  );
  return (
    <nav className={cx("lk-crumbs", className)} aria-label={label} data-size={size} data-custom-sep={separator != null || undefined} {...rest}>
      <ol className="lk-crumbs__list">
        {slots.map((s, i) => (
          <li key={s.kind === "more" ? "more" : s.index} className="lk-crumbs__item" data-more={s.kind === "more" || undefined}>
            {i > 0 && sep}
            {s.kind === "more" ? (
              <DM.Root modal={false}>
                <DM.Trigger className="lk-crumbs__more" aria-label={`${moreLabel} (${hidden.length})`}>
                  {Icon.more()}
                </DM.Trigger>
                <DM.Portal>
                  <DM.Content className="lk-menu lk-glass" align="start" sideOffset={6} collisionPadding={8}>
                    {hidden.map((h, j) => (
                      <DM.Item key={j} className="lk-menu__item" asChild>
                        <a href={h.href} onClick={h.onClick}>
                          <span className="lk-menu__check">{h.icon}</span>
                          <span className="lk-menu__text">{h.label}</span>
                        </a>
                      </DM.Item>
                    ))}
                  </DM.Content>
                </DM.Portal>
              </DM.Root>
            ) : (
              <Crumb item={s.item} current={s.index === n - 1} />
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Crumb({ item, current }: { item: BreadcrumbItem; current: boolean }) {
  const content = (
    <Fragment>
      {item.icon != null && (
        <span className="lk-crumbs__icon" aria-hidden="true">
          {item.icon}
        </span>
      )}
      <span className={item.iconOnly && item.icon != null ? "lk-sr-only" : "lk-crumbs__label"}>{item.label}</span>
    </Fragment>
  );
  if (current) {
    return item.href ? (
      <a className="lk-crumbs__link" href={item.href} aria-current="page" title={item.label} onClick={item.onClick}>
        {content}
      </a>
    ) : (
      <span className="lk-crumbs__link" aria-current="page" title={item.label}>
        {content}
      </span>
    );
  }
  return item.href || item.onClick ? (
    <a className="lk-crumbs__link" href={item.href} title={item.label} onClick={item.onClick}>
      {content}
    </a>
  ) : (
    <span className="lk-crumbs__link" title={item.label}>
      {content}
    </span>
  );
}
