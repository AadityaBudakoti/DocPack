import { useRef, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, neighbourFocusable, type Size } from "../internal";
import "./alert.css";

export type AlertTone = "info" | "success" | "warning" | "error" | "neutral";
const TONE: Record<AlertTone, Tone> = { info: "blue", success: "green", warning: "orange", error: "red", neutral: "gray" };
const ICON: Record<AlertTone, () => ReactNode> = {
  info: () => Icon.info(),
  success: () => Icon.success(),
  warning: () => Icon.warning(),
  error: () => Icon.error(),
  neutral: () => Icon.info(),
};
/** Words screen readers hear before the title, so the tone is never told by colour alone. */
const SPOKEN: Record<AlertTone, string> = { info: "Info", success: "Success", warning: "Warning", error: "Error", neutral: "Note" };

interface AlertBase {
  /** info (blue), success (green), warning (orange), error (red) or neutral (gray). */
  tone?: AlertTone;
  /** Bold first line. */
  title?: ReactNode;
  /** Body text or any content. */
  children?: ReactNode;
  /** Buttons or links (rendered after the body). */
  actions?: ReactNode;
  /** Replace the tone icon, or `false` for none. */
  icon?: ReactNode | false;
  /** Shown when true (default). Controlled with `onOpenChange`. */
  open?: boolean;
  /** Initial visibility when uncontrolled (default true). */
  defaultOpen?: boolean;
  /** Called with `false` when the dismiss button is pressed. Providing it (or `dismissible`) shows the button. */
  onOpenChange?: (open: boolean) => void;
  /** Show the dismiss (×) button. Defaults to true when `onOpenChange` is given. */
  dismissible?: boolean;
  /** Accessible name of the dismiss button (default "Dismiss"). */
  dismissLabel?: string;
  /**
   * Only for alerts that appear in response to something (a failed save, a lost connection):
   * makes it a live region so screen readers announce it. error/warning interrupt (role=alert),
   * others wait (role=status). Leave off for alerts present when the page loads: those are read in place.
   */
  announce?: boolean;
  className?: string;
  style?: CSSProperties;
}

export interface AlertProps extends AlertBase {
  /** tinted: soft tone background (default). outline: hairline border on the surface. filled: strong, for rare critical messages. */
  variant?: "tinted" | "outline" | "filled";
  /** sm: compact single-line style, md (default), lg: more padding and a larger title. */
  size?: Size;
}

function useDismiss(open: boolean | undefined, defaultOpen: boolean, onOpenChange: ((o: boolean) => void) | undefined) {
  const [isOpen, setOpen] = useControllableState(open, defaultOpen, onOpenChange, "Alert");
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = () => {
    // Don't drop keyboard users on <body>: move focus to the next control before it disappears.
    const el = ref.current;
    if (el && el.contains(document.activeElement)) neighbourFocusable(el)?.focus({ preventScroll: true });
    setOpen(false);
  };
  return { isOpen, dismiss, ref };
}

/** Inline message in one of four tones, with title, body, actions and an optional dismiss button. */
export function Alert({
  tone = "info",
  variant = "tinted",
  size = "md",
  title,
  children,
  actions,
  icon,
  open,
  defaultOpen = true,
  onOpenChange,
  dismissible,
  dismissLabel = "Dismiss",
  announce = false,
  className,
  style,
}: AlertProps) {
  const reduced = useReducedMotion();
  const { isOpen, dismiss, ref } = useDismiss(open, defaultOpen, onOpenChange);
  const canDismiss = dismissible ?? !!onOpenChange;
  const role = announce ? (tone === "error" || tone === "warning" ? "alert" : "status") : undefined;
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          ref={ref}
          key="a"
          className={cx("lk-alert", className)}
          data-tone={TONE[tone]}
          data-variant={variant}
          data-size={size}
          role={role}
          style={style}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0, marginBlock: 0, paddingBlock: 0, transition: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } }}
        >
          {icon !== false && (
            <span className="lk-alert__icon" aria-hidden="true">
              {icon ?? ICON[tone]()}
            </span>
          )}
          <div className="lk-alert__main">
            {title != null ? (
              <p className="lk-alert__title">
                <span className="lk-sr-only">{SPOKEN[tone]}: </span>
                {title}
              </p>
            ) : (
              <span className="lk-sr-only">{SPOKEN[tone]}: </span>
            )}
            {children != null && <div className="lk-alert__body">{children}</div>}
            {actions != null && <div className="lk-alert__actions">{actions}</div>}
          </div>
          {canDismiss && (
            <button type="button" className="lk-alert__close" aria-label={dismissLabel} onClick={dismiss}>
              {Icon.close()}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface BannerProps extends AlertBase {
  /** Stick to the top of the scrolling area (default true). */
  sticky?: boolean;
  /** Accessible name of the banner region (default: the tone word, e.g. "Warning"). */
  label?: string;
}

/**
 * Page-level banner across the top of the app ("You're offline", "Scheduled maintenance tonight").
 * One line on wide screens, wraps on narrow ones; sticks to the top by default.
 */
export function Banner({
  tone = "info",
  title,
  children,
  actions,
  icon,
  open,
  defaultOpen = true,
  onOpenChange,
  dismissible,
  dismissLabel = "Dismiss",
  announce = false,
  sticky = true,
  label,
  className,
  style,
}: BannerProps) {
  const reduced = useReducedMotion();
  const { isOpen, dismiss, ref } = useDismiss(open, defaultOpen, onOpenChange);
  const canDismiss = dismissible ?? !!onOpenChange;
  const live = announce ? (tone === "error" || tone === "warning" ? "assertive" : "polite") : undefined;
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          ref={ref}
          key="b"
          className={cx("lk-banner", className)}
          data-tone={TONE[tone]}
          data-sticky={sticky || undefined}
          role="region"
          aria-label={label ?? SPOKEN[tone]}
          style={style}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0, transition: { duration: 0.2 } }}
        >
          <div className="lk-banner__inner">
            {icon !== false && (
              <span className="lk-banner__icon" aria-hidden="true">
                {icon ?? ICON[tone]()}
              </span>
            )}
            <div className="lk-banner__text" aria-live={live} aria-atomic={live ? true : undefined}>
              {title != null && <strong className="lk-banner__title">{title}</strong>}
              {children != null && <span className="lk-banner__body">{children}</span>}
            </div>
            {actions != null && <div className="lk-banner__actions">{actions}</div>}
            {canDismiss && (
              <button type="button" className="lk-banner__close" aria-label={dismissLabel} onClick={dismiss}>
                {Icon.close()}
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
