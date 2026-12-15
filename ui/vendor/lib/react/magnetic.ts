import { useEffect, useRef, type PointerEvent } from "react";
import { useSpring, type MotionValue } from "motion/react";
import { MEDIA } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "./provider";

export interface MagneticOptions {
  enabled?: boolean;
  /** Fraction of the pointer's offset from centre that the element follows. */
  strength?: number;
  /** Hard cap in px. Keep small: a target that runs away from the cursor is harder to click. */
  max?: number;
}

export interface Magnetic {
  x: MotionValue<number>;
  y: MotionValue<number>;
  active: boolean;
  handlers: {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => void;
    onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    onPointerLeave: (e: PointerEvent<HTMLElement>) => void;
  };
}

const SPRING = { stiffness: 260, damping: 20, mass: 0.6 };

/**
 * Pulls an element a few pixels toward the pointer while hovered.
 * Off on touch-only devices and under reduced motion.
 *
 * The element's rectangle is measured once on enter (and again after scroll), not on
 * every move: measuring the moving element would feed its own offset back in and drift.
 */
export function useMagnetic({ enabled = true, strength = 0.22, max = 6 }: MagneticOptions = {}): Magnetic {
  const reduced = useReducedMotion();
  const touchOnly = useMedia(MEDIA.noHover);
  const active = enabled && !reduced && !touchOnly;
  const x = useSpring(0, SPRING);
  const y = useSpring(0, SPRING);
  const rect = useRef<DOMRect | null>(null);
  const el = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) {
      x.jump(0);
      y.jump(0);
    }
  }, [active, x, y]);

  useEffect(() => {
    const invalidate = () => {
      rect.current = null;
    };
    // Alt-tab while hovering never fires pointerleave: settle back.
    const settle = () => {
      x.set(0);
      y.set(0);
      rect.current = null;
    };
    window.addEventListener("scroll", invalidate, { passive: true, capture: true });
    window.addEventListener("resize", invalidate);
    window.addEventListener("blur", settle);
    return () => {
      window.removeEventListener("scroll", invalidate, { capture: true });
      window.removeEventListener("resize", invalidate);
      window.removeEventListener("blur", settle);
    };
  }, [x, y]);

  const measure = (target: HTMLElement) => {
    // Subtract the current offset so the rect is the element's resting position.
    const r = target.getBoundingClientRect();
    rect.current = new DOMRect(r.left - x.get(), r.top - y.get(), r.width, r.height);
    el.current = target;
  };

  const clamp = (v: number) => Math.max(-max, Math.min(max, v));

  return {
    x,
    y,
    active,
    handlers: {
      onPointerEnter: (e) => {
        if (!active || e.pointerType === "touch") return;
        measure(e.currentTarget);
      },
      onPointerMove: (e) => {
        if (!active || e.pointerType === "touch") return;
        if (!rect.current || el.current !== e.currentTarget) measure(e.currentTarget);
        const r = rect.current!;
        x.set(clamp((e.clientX - (r.left + r.width / 2)) * strength));
        y.set(clamp((e.clientY - (r.top + r.height / 2)) * strength));
      },
      onPointerLeave: () => {
        x.set(0);
        y.set(0);
        rect.current = null;
      },
    },
  };
}
