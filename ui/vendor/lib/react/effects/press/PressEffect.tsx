import { Children, cloneElement, isValidElement, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactElement } from "react";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import "../effects.css";
import "./press.css";

export interface PressEffectProps {
  /** One element (button, link, card). It keeps its own role and handlers; the press feedback is added to it. */
  children: ReactElement;
  /** Scale while pressed. Default 0.97 (iOS-like). 1 = dim only. */
  scale?: number;
  /** Dim slightly while pressed. Default true. */
  dim?: boolean;
  /** Turn the feedback off (e.g. while the control is disabled). */
  disabled?: boolean;
}

type AnyProps = Record<string, unknown> & { className?: string; style?: CSSProperties };

/**
 * iOS-style press feedback for any element: it shrinks a little and dims
 * while held, then springs back on release. Works with pointer, touch and the
 * keyboard (Space / Enter), cancels when a touch turns into a scroll, and has
 * no Android ripple. Reduce Motion: dim only, no scale. The feedback is a CSS
 * class, so an inline `transform`, `transition` or `all: unset` on the child overrides it.
 */
export function PressEffect({ children, scale = 0.97, dim = true, disabled = false }: PressEffectProps) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const keyDown = useRef(false);
  const child = Children.only(children);
  if (!isValidElement(child)) return child;
  const p = child.props as AnyProps;
  const call = (name: string, e: unknown) => (p[name] as ((e: unknown) => void) | undefined)?.(e);
  const on = () => !disabled && setPressed(true);
  const off = () => setPressed(false);
  return cloneElement(child as ReactElement<AnyProps>, {
    className: cx(p.className, "lk-press"),
    "data-pressed": pressed || undefined,
    "data-dim": dim || undefined,
    style: { "--lk-press-scale": reduced ? 1 : scale, ...p.style } as CSSProperties,
    onPointerDown: (e: PointerEvent) => {
      call("onPointerDown", e);
      if (e.button === 0) on();
    },
    onPointerUp: (e: PointerEvent) => {
      call("onPointerUp", e);
      off();
    },
    onPointerLeave: (e: PointerEvent) => {
      call("onPointerLeave", e);
      off();
    },
    onPointerCancel: (e: PointerEvent) => {
      call("onPointerCancel", e);
      off();
    },
    onKeyDown: (e: KeyboardEvent) => {
      call("onKeyDown", e);
      if ((e.key === " " || e.key === "Enter") && !e.repeat) {
        keyDown.current = true;
        on();
        // Enter activates on keydown, so release straight after a beat.
        if (e.key === "Enter") setTimeout(off, 120);
      }
    },
    onKeyUp: (e: KeyboardEvent) => {
      call("onKeyUp", e);
      if (keyDown.current) {
        keyDown.current = false;
        off();
      }
    },
    onBlur: (e: unknown) => {
      call("onBlur", e);
      off();
    },
  });
}
