import { forwardRef, type CSSProperties, type ElementType, type FocusEvent, type HTMLAttributes, type PointerEvent, type ReactNode } from "react";
import { MEDIA } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, type Intensity } from "../shared";
import "../effects.css";
import "./spotlight-card.css";

export interface SpotlightCardProps extends HTMLAttributes<HTMLElement> {
  children?: ReactNode;
  /** Element to render. Default "div". Use "article", "li" or "a" as fits. */
  as?: ElementType;
  /** Glow colour. Default: the accent colour. */
  color?: string;
  /** Diameter of the glow in px. Default 340. */
  size?: number;
  /** "subtle" (default), "medium" or "strong" glow. */
  intensity?: Intensity;
  /** Frosted glass surface (lk-glass). Default false: a plain surface card. */
  glass?: boolean;
  /** Light the border as well as the surface. Default true. */
  border?: boolean;
}

/**
 * A card whose surface and border catch a soft light where the pointer is.
 * The light is a pre-drawn circle moved with transforms (no repaint per move);
 * the border glow is the same light seen through a static ring mask. Keyboard
 * focus inside lights it from the centre. Touch and Reduce Motion show a
 * still, faint top-edge highlight instead.
 */
export const SpotlightCard = forwardRef<HTMLElement, SpotlightCardProps>(function SpotlightCard(
  { children, as: Tag = "div", color, size = 340, intensity = "subtle", glass = false, border = true, className, style, onPointerMove, onPointerEnter, onPointerLeave, onFocus, onBlur, ...rest },
  ref,
) {
  const reduced = useReducedMotion();
  const touch = useMedia(MEDIA.noHover);
  const still = reduced || touch;
  const k = intensityScale(intensity);

  const place = (el: HTMLElement, x: number, y: number) => {
    const t = `translate3d(${x - size / 2}px, ${y - size / 2}px, 0)`;
    el.querySelectorAll<HTMLElement>(":scope > .lk-spotcard__fx .lk-spotcard__light").forEach((l) => (l.style.transform = t));
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    onPointerMove?.(e);
    if (still || e.pointerType === "touch") return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    place(el, e.clientX - r.left, e.clientY - r.top);
    el.setAttribute("data-lit", "pointer");
  };
  const enter = (e: PointerEvent<HTMLElement>) => {
    onPointerEnter?.(e);
    move(e);
  };
  const leave = (e: PointerEvent<HTMLElement>) => {
    onPointerLeave?.(e);
    if (e.currentTarget.getAttribute("data-lit") === "pointer") e.currentTarget.removeAttribute("data-lit");
  };

  return (
    <Tag
      ref={ref}
      className={cx("lk-spotcard", glass && "lk-glass", className)}
      data-still={still || undefined}
      data-border={border || undefined}
      style={{ "--lk-sc-color": color, "--lk-sc-size": `${size}px`, "--lk-sc-a": Math.min(1, 0.16 * k), "--lk-sc-ba": Math.min(1, 0.7 * k), ...style } as CSSProperties}
      onPointerMove={move}
      onPointerEnter={enter}
      onPointerLeave={leave}
      onFocus={(e: FocusEvent<HTMLElement>) => {
        onFocus?.(e);
        const el = e.currentTarget;
        let visible = true;
        try {
          visible = el.matches(":focus-visible") || !!el.querySelector(":focus-visible");
        } catch {
          /* old browsers: treat as keyboard focus */
        }
        if (still || !visible) return;
        place(el, el.clientWidth / 2, el.clientHeight / 2);
        el.setAttribute("data-lit", "focus");
      }}
      onBlur={(e: FocusEvent<HTMLElement>) => {
        onBlur?.(e);
        const el = e.currentTarget;
        if (!el.contains(e.relatedTarget as Node | null) && el.getAttribute("data-lit") === "focus") el.removeAttribute("data-lit");
      }}
      {...rest}
    >
      <span className="lk-spotcard__fx" aria-hidden="true">
        <span className="lk-spotcard__surface">
          <span className="lk-spotcard__light" style={{ width: size, height: size }} />
        </span>
        {border && (
          <span className="lk-spotcard__ring">
            <span className="lk-spotcard__light" style={{ width: size, height: size }} />
          </span>
        )}
      </span>
      {children}
    </Tag>
  );
});
