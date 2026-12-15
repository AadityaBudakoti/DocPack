import type { HTMLAttributes, ReactNode } from "react";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, type Size } from "../internal";
import "./steps.css";

export type StepStatus = "complete" | "current" | "upcoming" | "error";

export interface StepItem {
  /** Stable id (used as the value). */
  id: string;
  /** Step name. Long names wrap; on narrow screens horizontal steps show only the current one's name. */
  title: ReactNode;
  /** Plain-text name for announcements when `title` is not a string. */
  textValue?: string;
  /** Second line ("Address and delivery slot"). */
  description?: ReactNode;
  /** Override the status worked out from the current step (e.g. "error" on a step that failed validation). */
  status?: StepStatus;
  /** Mark as optional ("Optional" is shown and read). */
  optional?: boolean;
  /** Not clickable even when complete. */
  disabled?: boolean;
}

export interface StepsProps extends Omit<HTMLAttributes<HTMLElement>, "defaultValue" | "onChange"> {
  steps: StepItem[];
  /** Id of the current step. Steps before it are complete, after it upcoming. */
  value?: string;
  /** Initial current step when uncontrolled (default: the first). */
  defaultValue?: string;
  /** Called when a completed step is clicked (going back). Without it, steps are not clickable. */
  onValueChange?: (id: string) => void;
  /** Lay steps out in a row (default) or a column with descriptions under each title. */
  orientation?: "horizontal" | "vertical";
  /** Let users jump forward to upcoming steps too (for non-linear flows). */
  allowSkip?: boolean;
  /** sm: 22px markers, md: 28px (default), lg: 34px. */
  size?: Size;
  /** Accessible name of the list (default "Progress"). */
  label?: string;
  className?: string;
}

const SPOKEN: Record<StepStatus, string> = { complete: "Completed", current: "Current step", upcoming: "Not started", error: "Needs attention" };

/**
 * Generic steps indicator (horizontal or vertical). Completed steps can be clicked to go back.
 * For the commerce checkout there's `CheckoutSteps` in `@aadi-ui/commerce`; this is the general one.
 */
export function Steps({ steps, value, defaultValue, onValueChange, orientation = "horizontal", allowSkip = false, size = "md", label = "Progress", className, ...rest }: StepsProps) {
  const [current, setCurrent] = useControllableState(value, defaultValue ?? steps[0]?.id ?? "", onValueChange, "Steps");
  const ci = Math.max(0, steps.findIndex((s) => s.id === current));
  const clickable = !!onValueChange;
  return (
    <nav className={cx("lk-steps", className)} data-orientation={orientation} data-size={size} aria-label={label} {...rest}>
      <ol className="lk-steps__list">
        {steps.map((s, i) => {
          const status: StepStatus = s.status ?? (i < ci ? "complete" : i === ci ? "current" : "upcoming");
          const canClick = clickable && !s.disabled && i !== ci && (status === "complete" || status === "error" || allowSkip);
          const marker = (
            <span className="lk-steps__marker" aria-hidden="true">
              {status === "complete" ? Icon.check() : status === "error" ? "!" : i + 1}
            </span>
          );
          const text = (
            <span className="lk-steps__text">
              <span className="lk-sr-only">{SPOKEN[status]}: </span>
              <span className="lk-steps__title">{s.title}</span>
              {s.optional && <span className="lk-steps__opt">Optional</span>}
              {s.description != null && <span className="lk-steps__desc">{s.description}</span>}
            </span>
          );
          return (
            <li key={s.id} className="lk-steps__item" data-status={status} aria-current={i === ci ? "step" : undefined}>
              {canClick ? (
                <button type="button" className="lk-steps__btn" onClick={() => setCurrent(s.id)}>
                  {marker}
                  {text}
                </button>
              ) : (
                <span className="lk-steps__btn" data-static="">
                  {marker}
                  {text}
                </span>
              )}
              {i < steps.length - 1 && <span className="lk-steps__line" aria-hidden="true" data-done={i < ci || undefined} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
