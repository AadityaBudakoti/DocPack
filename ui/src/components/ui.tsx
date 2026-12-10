import type { ReactNode } from "react";
import type { Tone } from "@lib/core";
import { Button, cx } from "@lib/react";
import { formatBytes, splitPath } from "../format";
import { IconReveal, IconWarning } from "./icons";

export function Section({
  title,
  subtitle,
  actions,
  children,
  className,
  id,
  flush,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  /** No inner padding (for tables that run edge to edge). */
  flush?: boolean;
}) {
  const headingId = id ? `${id}-h` : undefined;
  return (
    <section className={cx("dp-card lk-glass", flush && "dp-card--flush", className)} aria-labelledby={title ? headingId : undefined} id={id}>
      {(title || actions) && (
        <header className="dp-card__head">
          <div className="dp-card__titles">
            {title && <h2 id={headingId} className="dp-card__title">{title}</h2>}
            {subtitle && <p className="dp-card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="dp-card__actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Badge({ tone = "gray", children, icon }: { tone?: Tone; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className="dp-badge" data-tone={tone}>
      {icon}
      {children}
    </span>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="dp-empty">
      {icon && <div className="dp-empty__icon">{icon}</div>}
      <p className="dp-empty__title">{title}</p>
      {children && <div className="dp-empty__body">{children}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="dp-error" role="alert">
      <IconWarning />
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="plain" magnetic={false} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Two-line path: file or folder name in bold, its parent folder underneath (truncated from the left). */
export function PathCell({ path, name, detail }: { path: string; name?: string; detail?: ReactNode }) {
  const { dir, leaf } = splitPath(path);
  return (
    <div className="dp-path" title={path}>
      <span className="dp-path__leaf">{name ?? leaf}</span>
      <span className="dp-path__dir">
        <bdi>{dir || path}</bdi>
      </span>
      {detail && <span className="dp-path__detail">{detail}</span>}
    </div>
  );
}

export function RevealButton({ path, onReveal, label }: { path: string; onReveal: (p: string) => void; label: string }) {
  return (
    <Button size="sm" variant="tinted" magnetic={false} leadingIcon={<IconReveal size={15} />} onClick={() => onReveal(path)} aria-label={`Show ${label} in File Explorer`}>
      Show
    </Button>
  );
}

export function Bytes({ value, prefix }: { value: number; prefix?: string }) {
  return (
    <span className="dp-num">
      {prefix}
      {formatBytes(value)}
    </span>
  );
}

/** Thin progress track. No value = indeterminate shimmer. */
export function Meter({ value, label, tone = "blue" }: { value?: number; label: string; tone?: Tone }) {
  const det = typeof value === "number" && Number.isFinite(value);
  const pct = det ? Math.max(0, Math.min(1, value!)) * 100 : undefined;
  return (
    <div
      className="dp-meter"
      data-tone={tone}
      role="progressbar"
      aria-label={label}
      aria-valuemin={det ? 0 : undefined}
      aria-valuemax={det ? 100 : undefined}
      aria-valuenow={det ? Math.round(pct!) : undefined}
      data-indeterminate={!det || undefined}
    >
      <span className="dp-meter__fill" style={det ? { width: `${pct}%` } : undefined} />
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="dp-skeleton" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}
