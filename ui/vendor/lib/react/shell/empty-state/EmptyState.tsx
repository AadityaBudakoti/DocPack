import { createElement, type HTMLAttributes, type ReactNode } from "react";
import type { Tone } from "@aadi-ui/core";
import { cx } from "../../utils";
import { Icon, type Size } from "../internal";
import "./empty-state.css";

export type EmptyPreset = "no-results" | "no-data" | "error" | "offline" | "no-permission";

const PRESETS: Record<EmptyPreset, { icon: () => ReactNode; title: string; body: string; tone: Tone }> = {
  "no-results": { icon: () => Icon.search(), title: "No results", body: "Try a different search or remove some filters.", tone: "gray" },
  "no-data": { icon: () => Icon.inbox(), title: "Nothing here yet", body: "When there’s something to show, it will appear here.", tone: "blue" },
  error: { icon: () => Icon.warning(), title: "Something went wrong", body: "We couldn’t load this. Check your connection and try again.", tone: "red" },
  offline: { icon: () => Icon.offline(), title: "You’re offline", body: "Reconnect to the internet to see the latest.", tone: "gray" },
  "no-permission": { icon: () => Icon.lock(), title: "You don’t have access", body: "Ask an owner to share this with you.", tone: "orange" },
};

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Ready-made icon, title and text for common cases. Any prop you pass overrides the preset's. */
  preset?: EmptyPreset;
  /** Small icon in a tinted circle. `false` hides it. */
  icon?: ReactNode | false;
  /** Larger artwork instead of the icon (an SVG scene). Decorative: it is hidden from screen readers. */
  illustration?: ReactNode;
  /** Heading. */
  title?: ReactNode;
  /** Explanation and what to do next. */
  children?: ReactNode;
  /** For "no-results": the search text, quoted in the default title ("No results for “mango”"). */
  query?: string;
  /** Main call to action (a Button). */
  primaryAction?: ReactNode;
  /** Secondary action (a plain Button or link). */
  secondaryAction?: ReactNode;
  /** sm: inside a card or table, md: a panel (default), lg: a whole page. */
  size?: Size;
  /** Icon tint colour. Defaults to the preset's, otherwise gray. */
  tone?: Tone;
  /** Heading level (default 3; use 2 for a whole page). */
  headingLevel?: 2 | 3 | 4;
  /**
   * Announce the message when it appears (e.g. a search that returned nothing). Errors use role=alert,
   * everything else role=status. Leave off when the empty state is there on page load.
   */
  announce?: boolean;
  className?: string;
}

/** Calm placeholder for "nothing to show": icon or artwork, a title, an explanation and next steps. */
export function EmptyState({
  preset,
  icon,
  illustration,
  title,
  children,
  query,
  primaryAction,
  secondaryAction,
  size = "md",
  tone,
  headingLevel = 3,
  announce = false,
  className,
  ...rest
}: EmptyStateProps) {
  const p = preset ? PRESETS[preset] : undefined;
  const t = title ?? (preset === "no-results" && query ? `No results for “${query}”` : p?.title);
  const body = children ?? p?.body;
  const ic = icon === false ? null : (icon ?? p?.icon());
  const role = announce ? (preset === "error" ? "alert" : "status") : undefined;
  return (
    <div className={cx("lk-empty", className)} data-size={size} data-tone={tone ?? p?.tone ?? "gray"} role={role} {...rest}>
      {illustration != null ? (
        <div className="lk-empty__art" aria-hidden="true">
          {illustration}
        </div>
      ) : (
        ic != null && (
          <div className="lk-empty__icon" aria-hidden="true">
            {ic}
          </div>
        )
      )}
      {t != null && createElement(`h${headingLevel}`, { className: "lk-empty__title" }, t)}
      {body != null && <div className="lk-empty__body">{body}</div>}
      {(primaryAction != null || secondaryAction != null) && (
        <div className="lk-empty__actions">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
