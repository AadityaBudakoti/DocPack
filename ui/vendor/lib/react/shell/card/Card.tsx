import { createElement, useId, type HTMLAttributes, type MouseEventHandler, type ReactNode } from "react";
import { cx } from "../../utils";
import type { Size } from "../internal";
import "./card.css";

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "onClick"> {
  /** Card heading. Becomes the link/button of an interactive card, so its text is the card's accessible name. */
  title?: ReactNode;
  /** Secondary line under the title. */
  description?: ReactNode;
  /** Buttons or menus at the end of the header (they stay separately clickable on interactive cards). */
  actions?: ReactNode;
  /** Image, chart or illustration shown edge to edge above the header. Give images fixed aspect ratios. */
  media?: ReactNode;
  /** Row at the bottom, separated by a hairline. */
  footer?: ReactNode;
  /** Body content. */
  children?: ReactNode;
  /** Makes the whole card a link: the title becomes an `<a>` whose hit area covers the card. */
  href?: string;
  /** Makes the whole card a button (the title becomes the button). Ignored when `href` is set. */
  onClick?: MouseEventHandler<HTMLElement>;
  /** plain: white surface with a hairline (default). outlined: no shadow. glass: frosted (over imagery). sunken: grouped background. */
  variant?: "plain" | "outlined" | "glass" | "sunken";
  /** Padding scale: sm 12px, md 20px (default), lg 28px. */
  size?: Size;
  /** Heading level of the title (default 3). */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** Element to render as (default "section" when it has a title, otherwise "div"). Use "article" for self-contained items, "li" in lists. */
  as?: "div" | "section" | "article" | "li";
  /** Dims the card and makes an interactive card inert. */
  disabled?: boolean;
  className?: string;
}

/**
 * Generic container with an optional header (title, description, actions), media, body and footer.
 * Interactive cards use the "stretched link" pattern: one real link or button (the title) whose
 * hit area covers the card, so screen readers hear one clear name and nested actions still work.
 */
export function Card({
  title,
  description,
  actions,
  media,
  footer,
  children,
  href,
  onClick,
  variant = "plain",
  size = "md",
  headingLevel = 3,
  as,
  disabled,
  className,
  ...rest
}: CardProps) {
  const id = useId();
  const interactive = !!href || !!onClick;
  const titleId = `${id}-t`;
  const descId = `${id}-d`;
  const titleInner = interactive ? (
    href ? (
      <a className="lk-card__link" href={disabled ? undefined : href} aria-disabled={disabled || undefined} aria-describedby={description ? descId : undefined}>
        {title}
      </a>
    ) : (
      <button type="button" className="lk-card__link" onClick={onClick} disabled={disabled} aria-describedby={description ? descId : undefined}>
        {title}
      </button>
    )
  ) : (
    title
  );
  const Tag = as ?? (title != null ? "section" : "div");
  return createElement(
    Tag,
    {
      className: cx("lk-card", interactive && "lk-card--interactive", className),
      "data-variant": variant,
      "data-size": size,
      "data-disabled": disabled || undefined,
      "aria-labelledby": title != null && Tag === "section" ? titleId : undefined,
      ...rest,
    },
    media != null && <div className="lk-card__media">{media}</div>,
    (title != null || description != null || actions != null) && (
      <div className="lk-card__header">
        <div className="lk-card__heading">
          {title != null && createElement(`h${headingLevel}`, { id: titleId, className: "lk-card__title" }, titleInner)}
          {description != null && (
            <p id={descId} className="lk-card__desc">
              {description}
            </p>
          )}
        </div>
        {actions != null && <div className="lk-card__actions">{actions}</div>}
      </div>
    ),
    children != null && <div className="lk-card__body">{children}</div>,
    footer != null && <div className="lk-card__footer">{footer}</div>,
  );
}
