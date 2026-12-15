import { createElement, type HTMLAttributes, type ReactNode } from "react";
import { cx } from "../../utils";
import type { Size } from "../internal";
import "./page-header.css";

export interface PageHeaderProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Page title (rendered as the page's h1 by default). */
  title: ReactNode;
  /** One or two lines under the title. */
  description?: ReactNode;
  /** Slot above the title, usually `<Breadcrumbs>`. */
  breadcrumbs?: ReactNode;
  /** Buttons at the end of the title row. They wrap under the title on narrow screens. */
  actions?: ReactNode;
  /** Small items next to the title (a status badge, "Last edited 2h ago"). */
  meta?: ReactNode;
  /** Slot under the header, usually `<Tabs>` for the page's sections. */
  tabs?: ReactNode;
  /** Heading level (default 1). */
  headingLevel?: 1 | 2 | 3;
  /** sm: 22px title, md: 28px (default), lg: 34px (iOS large title). */
  size?: Size;
  /** Draw a hairline under the header. */
  divider?: boolean;
  className?: string;
}

/** Title block at the top of a page: breadcrumbs, title, description, actions and a tabs row. */
export function PageHeader({ title, description, breadcrumbs, actions, meta, tabs, headingLevel = 1, size = "md", divider = false, className, ...rest }: PageHeaderProps) {
  return (
    <header className={cx("lk-pagehead", className)} data-size={size} data-divider={divider || undefined} {...rest}>
      {breadcrumbs != null && <div className="lk-pagehead__crumbs">{breadcrumbs}</div>}
      <div className="lk-pagehead__row">
        <div className="lk-pagehead__text">
          <div className="lk-pagehead__titlerow">
            {createElement(`h${headingLevel}`, { className: "lk-pagehead__title" }, title)}
            {meta != null && <div className="lk-pagehead__meta">{meta}</div>}
          </div>
          {description != null && <p className="lk-pagehead__desc">{description}</p>}
        </div>
        {actions != null && <div className="lk-pagehead__actions">{actions}</div>}
      </div>
      {tabs != null && <div className="lk-pagehead__tabs">{tabs}</div>}
    </header>
  );
}

export interface SectionHeaderProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Section title. */
  title: ReactNode;
  /** Secondary line under the title. */
  description?: ReactNode;
  /** Buttons or a "See all" link at the end of the row. */
  actions?: ReactNode;
  /** Heading level (default 2). */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** sm: 13px uppercase-free caption style (like iOS grouped lists), md: 17px (default), lg: 22px. */
  size?: Size;
  /** Optional id for the heading, to label a section with aria-labelledby. */
  headingId?: string;
  className?: string;
}

/** Heading row for a section inside a page. */
export function SectionHeader({ title, description, actions, headingLevel = 2, size = "md", headingId, className, ...rest }: SectionHeaderProps) {
  return (
    <div className={cx("lk-secthead", className)} data-size={size} {...rest}>
      <div className="lk-secthead__text">
        {createElement(`h${headingLevel}`, { className: "lk-secthead__title", id: headingId }, title)}
        {description != null && <p className="lk-secthead__desc">{description}</p>}
      </div>
      {actions != null && <div className="lk-secthead__actions">{actions}</div>}
    </div>
  );
}
