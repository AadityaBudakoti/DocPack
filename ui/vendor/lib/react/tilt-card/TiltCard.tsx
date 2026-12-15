import { forwardRef, useEffect, useRef, type HTMLAttributes, type PointerEvent, type ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from "motion/react";
import { MEDIA, springs } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./tilt-card.css";

type NativeDivProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "onAnimationEnd"
>;

export interface TiltCardProps extends NativeDivProps {
  /** Maximum rotation in degrees at the card's edges. */
  maxTilt?: number;
  /** Scale while hovered. 1 disables the lift. */
  hoverScale?: number;
  /** Moving specular highlight that follows the pointer. */
  glare?: boolean;
  /** Use the glass material for the card surface. */
  glass?: boolean;
  /** Card content. */
  children: ReactNode;
}

/**
 * A card that tilts toward the pointer like a physical object.
 * Turns itself off for touch-only devices (tilt would fight scrolling)
 * and when reduced motion is requested.
 */
export const TiltCard = forwardRef<HTMLDivElement, TiltCardProps>(function TiltCard(
  {
    maxTilt = 8,
    hoverScale = 1.015,
    glare = true,
    glass = true,
    className,
    children,
    onPointerMove,
    onPointerLeave,
    onPointerCancel,
    style,
    ...rest
  },
  forwardedRef,
) {
  const reduced = useReducedMotion();
  const touchOnly = useMedia(MEDIA.noHover);
  const enabled = !reduced && !touchOnly;
  const localRef = useRef<HTMLDivElement | null>(null);

  // Normalised pointer position, 0–1, springing back to centre (0.5).
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const active = useMotionValue(0);
  const sx = useSpring(px, springs.follow);
  const sy = useSpring(py, springs.follow);
  const sActive = useSpring(active, springs.follow);

  const rotateY = useTransform(sx, [0, 1], [-maxTilt, maxTilt]);
  const rotateX = useTransform(sy, [0, 1], [maxTilt, -maxTilt]);
  const scale = useTransform(sActive, [0, 1], [1, hoverScale]);
  const glareX = useTransform(sx, (v) => `${v * 100}%`);
  const glareY = useTransform(sy, (v) => `${v * 100}%`);
  const glareOpacity = useTransform(sActive, [0, 1], [0, 1]);
  const glareBg = useMotionTemplate`radial-gradient(60% 60% at ${glareX} ${glareY}, var(--lk-tilt-glare) 0%, transparent 70%)`;

  const reset = () => {
    px.set(0.5);
    py.set(0.5);
    active.set(0);
    localRef.current?.removeAttribute("data-active");
  };

  // Settle flat if the effect is switched off mid-hover, or the window loses focus
  // (alt-tab while hovering never fires pointerleave).
  useEffect(() => {
    if (!enabled) {
      reset();
      sx.jump(0.5);
      sy.jump(0.5);
      sActive.jump(0);
    }
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (!enabled || e.pointerType === "touch") return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect(); // re-measured each move: survives scroll and resize mid-hover
    if (!r.width || !r.height) return;
    px.set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    py.set(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
    active.set(1);
    el.setAttribute("data-active", "");
  };

  const handleLeave = (e: PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    reset();
  };

  const handleCancel = (e: PointerEvent<HTMLDivElement>) => {
    onPointerCancel?.(e);
    reset();
  };

  return (
    <motion.div
      ref={(node) => {
        localRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      className={cx("lk-tilt", glass && "lk-glass", className)}
      style={enabled ? { ...style, rotateX, rotateY, scale, transformPerspective: 900 } : style}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onPointerCancel={handleCancel}
      {...(rest as object)}
    >
      {children}
      {glare && enabled && (
        <motion.span className="lk-tilt__glare" aria-hidden="true" style={{ background: glareBg, opacity: glareOpacity }} />
      )}
    </motion.div>
  );
});
