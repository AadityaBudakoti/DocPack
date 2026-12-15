import { forwardRef, useEffect, useId, useRef, type ReactNode } from "react";
import { useIsoLayoutEffect } from "../../hooks";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { Icons } from "../shared/icons";
import "./error-summary.css";

export interface FormError {
  /** id of the field's control (or of a radio/checkbox fieldset); the link focuses it. */
  id: string;
  /** The same message the field shows, ideally. */
  message: ReactNode;
}

export interface ErrorSummaryProps {
  /** Current errors. Renders nothing when empty (unless `resolved` is set). */
  errors: FormError[];
  /** Heading. Default: “There is a problem” / “There are 3 problems”. */
  title?: ReactNode;
  /** Change this on every failed submit (e.g. a submit counter) to move focus here again. */
  focusKey?: unknown;
  /** Move focus to the summary when `focusKey` changes. Default true. */
  autoFocus?: boolean;
  /**
   * Shown in place of the list once every error is fixed (e.g. “Everything’s filled in. You can book now.”).
   * The box keeps the height it had, so nothing below it moves while someone is clicking Submit,
   * and the message is announced politely. Pass it only after a failed submit.
   */
  resolved?: ReactNode;
  className?: string;
}

const FOCUSABLE = 'input:not([type="hidden"]):not(:disabled):not([aria-hidden="true"]), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Focuses a field by id; for a fieldset, its checked or first control. Scrolls so the label is visible too. */
export function focusField(id: string, reduced = false) {
  const el = document.getElementById(id);
  if (!el) return;
  const target = el.matches(FOCUSABLE) ? el : (el.querySelector<HTMLElement>("input:checked:not(:disabled)") ?? el.querySelector<HTMLElement>(FOCUSABLE));
  const block = el.closest(".lk-field, fieldset") ?? el;
  block.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  (target ?? el).focus({ preventScroll: true });
}

/**
 * The list of problems at the top of a form after a failed submit. It takes focus
 * (so screen readers read it), and each item links to and focuses its field.
 */
export const ErrorSummary = forwardRef<HTMLDivElement, ErrorSummaryProps>(function ErrorSummary({ errors, title, focusKey, autoFocus = true, resolved, className }, ref) {
  const own = useRef<HTMLDivElement | null>(null);
  // Height of the last error list, so the “resolved” box can hold the same space.
  const lastHeight = useRef(0);
  useIsoLayoutEffect(() => {
    if (errors.length && own.current) lastHeight.current = own.current.offsetHeight;
  });
  const titleId = useId();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!autoFocus || !errors.length) return;
    const el = own.current;
    if (!el) return;
    el.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);
  if (!errors.length) {
    if (resolved == null || resolved === false) return null;
    return (
      <div className={cx("lk-errsum", className)} data-resolved="" role="status" style={lastHeight.current ? { minBlockSize: lastHeight.current } : undefined}>
        <p className="lk-errsum__title">
          <span className="lk-errsum__icon" aria-hidden="true">{Icons.check}</span>
          {resolved}
        </p>
      </div>
    );
  }
  const n = errors.length;
  return (
    <div
      ref={(node) => {
        own.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      className={cx("lk-errsum", className)}
      role="alert"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-still={reduced || undefined}
    >
      <h2 id={titleId} className="lk-errsum__title">
        <span className="lk-errsum__icon" aria-hidden="true">{Icons.alert}</span>
        {title ?? (n === 1 ? "There is a problem" : `There are ${n} problems`)}
      </h2>
      <ul className="lk-errsum__list">
        {errors.map((e) => (
          <li key={e.id}>
            <a
              href={`#${e.id}`}
              onClick={(ev) => {
                ev.preventDefault();
                focusField(e.id, reduced);
              }}
            >
              {e.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
});
