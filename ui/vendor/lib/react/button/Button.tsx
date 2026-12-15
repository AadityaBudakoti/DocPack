import {
  forwardRef,
  useEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { motion, useAnimationControls } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { useControllableState } from "../hooks";
import { useMagnetic } from "../magnetic";
import { cx } from "../utils";
import "./button.css";

export type ButtonVariant = "filled" | "glass" | "tinted" | "plain" | "destructive";
export type ButtonSize = "sm" | "md" | "lg";

type NativeButtonProps = Omit<
  ComponentPropsWithoutRef<"button">,
  // Motion owns these handler names with different signatures.
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "onAnimationEnd"
>;

export interface ButtonProps extends NativeButtonProps {
  /**
   * filled: primary action. tinted / plain: secondary, on plain surfaces only.
   * glass: over photos, video, maps or gradients. destructive: filled + red.
   */
  variant?: ButtonVariant;
  /** Colour family. Defaults to blue (red for destructive). */
  tone?: Tone;
  /** "sm", "md" or "lg". Default "md". */
  size?: ButtonSize;
  /** Shows a spinner, keeps the button's width, blocks clicks and keeps focus. */
  loading?: boolean;
  /** Accessible name used while loading. */
  loadingLabel?: string;
  /** Icon before the text. */
  leadingIcon?: ReactNode;
  /** Icon after the text. */
  trailingIcon?: ReactNode;
  /** Square button with only an icon. Requires `aria-label`. */
  iconOnly?: boolean;
  /** Stretch to the container width. */
  block?: boolean;
  /**
   * Leans a few px toward the pointer. Default: on, except for block and plain buttons
   * (a full-width bar or a text link should not move). Off on touch and reduced motion.
   */
  magnetic?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "filled",
    tone,
    size = "md",
    loading = false,
    loadingLabel = "Loading",
    leadingIcon,
    trailingIcon,
    iconOnly = false,
    block = false,
    magnetic,
    disabled,
    type = "button", // never submit a form by accident
    className,
    style,
    children,
    onClick,
    onPointerEnter,
    onPointerMove,
    onPointerLeave,
    ...rest
  },
  ref,
) {
  const reduced = useReducedMotion();
  const inert = disabled || loading;
  const mag = useMagnetic({ enabled: (magnetic ?? (!block && variant !== "plain")) && !inert });
  const resolvedTone = tone ?? (variant === "destructive" ? "red" : undefined);

  const ariaLabel = rest["aria-label"];
  const ariaLabelledBy = rest["aria-labelledby"];
  useEffect(() => {
    if (import.meta.env?.DEV && iconOnly && !ariaLabel && !ariaLabelledBy) {
      console.warn("[Button] iconOnly buttons need an aria-label so screen readers can name them.");
    }
  }, [iconOnly, ariaLabel, ariaLabelledBy]);

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    // Loading uses aria-disabled (not `disabled`) so focus is not lost mid-action,
    // which means we must block the click and any form submit ourselves.
    if (loading) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      data-variant={variant}
      data-size={size}
      data-tone={resolvedTone}
      data-loading={loading || undefined}
      className={cx(
        "lk-button lk-focusable",
        variant === "glass" && "lk-glass",
        iconOnly && "lk-button--icon",
        block && "lk-button--block",
        className,
      )}
      style={mag.active ? { ...style, x: mag.x, y: mag.y } : style}
      whileTap={inert || reduced ? undefined : { scale: 0.965 }}
      transition={{ type: "spring", ...springs.press }}
      onClick={handleClick}
      onPointerEnter={(e: PointerEvent<HTMLButtonElement>) => {
        onPointerEnter?.(e);
        mag.handlers.onPointerEnter(e);
      }}
      onPointerMove={(e: PointerEvent<HTMLButtonElement>) => {
        onPointerMove?.(e);
        mag.handlers.onPointerMove(e);
      }}
      onPointerLeave={(e: PointerEvent<HTMLButtonElement>) => {
        onPointerLeave?.(e);
        mag.handlers.onPointerLeave(e);
      }}
      {...rest}
    >
      <span className="lk-button__content" aria-hidden={loading || undefined}>
        {leadingIcon && <span className="lk-button__icon">{leadingIcon}</span>}
        {children != null && children !== false && (
          <span className={iconOnly ? "lk-button__icon" : "lk-button__label"}>{children}</span>
        )}
        {trailingIcon && <span className="lk-button__icon">{trailingIcon}</span>}
      </span>
      {loading && (
        <>
          <span className="lk-button__spinner" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ transform: `rotate(${i * 45}deg)`, animationDelay: `${(i - 8) * 0.125}s` }} />
            ))}
          </span>
          <span className="lk-sr-only">{loadingLabel}</span>
        </>
      )}
    </motion.button>
  );
});

// ---------------------------------------------------------------------------

export interface ToggleButtonProps extends Omit<ButtonProps, "children" | "loading" | "onChange"> {
  /** Whether it is on (controlled). */
  pressed?: boolean;
  /** Initial state when uncontrolled. */
  defaultPressed?: boolean;
  /** Called with the new pressed state. */
  onPressedChange?: (pressed: boolean) => void;
  /** Icon or label; pass a function to swap it by state (e.g. outline vs filled heart). */
  children: ReactNode | ((pressed: boolean) => ReactNode);
}

/**
 * On/off button (like, bookmark, mute). Announces its state with aria-pressed,
 * so the label must stay constant ("Like"), not flip ("Like"/"Unlike").
 */
export const ToggleButton = forwardRef<HTMLButtonElement, ToggleButtonProps>(function ToggleButton(
  { pressed: pressedProp, defaultPressed = false, onPressedChange, children, onClick, ...rest },
  ref,
) {
  const [pressed, setPressed] = useControllableState(pressedProp, defaultPressed, onPressedChange, "ToggleButton");
  const reduced = useReducedMotion();
  const controls = useAnimationControls();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Pop only when turning on; turning off should be quiet.
    if (pressed && !reduced) void controls.start({ scale: [1, 1.28, 0.94, 1], transition: { duration: 0.42, times: [0, 0.35, 0.7, 1] } });
  }, [pressed, reduced, controls]);

  return (
    <Button
      ref={ref}
      aria-pressed={pressed}
      data-pressed={pressed || undefined}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) setPressed(!pressed);
      }}
      {...rest}
    >
      <motion.span className="lk-button__pop" animate={controls}>
        {typeof children === "function" ? children(pressed) : children}
      </motion.span>
    </Button>
  );
});
