import { useEffect, useRef, type CSSProperties } from "react";
import { MEDIA } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, useShouldAnimate, type Intensity } from "../shared";
import "../effects.css";
import "./spotlight.css";

export interface SpotlightProps {
  /** Colour of the light. Default: the accent colour (blue), which reads as a soft tint in light mode and a glow in dark mode. */
  color?: string;
  /** Diameter of the light in px. Default 560. */
  size?: number;
  /** "subtle" (default), "medium" or "strong" brightness. */
  intensity?: Intensity;
  /** Where the light rests (and stays on touch screens), as % of the section: [x, y]. Default [50, 0]. RTL mirrors x. */
  rest?: [number, number];
  /** Follow the pointer. Default true (fine pointers only; it rests on touch and with Reduce Motion). */
  follow?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * A soft pool of light that drifts after the pointer across its section,
 * easing in like a stage light. Put it first inside a `position: relative`
 * section; it listens to the section, never takes clicks, and moves with
 * transforms only. On touch, with Reduce Motion or off-screen it sits still.
 */
export function Spotlight({ color, size = 560, intensity = "subtle", rest = [50, 0], follow = true, className, style }: SpotlightProps) {
  const ref = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const touch = useMedia(MEDIA.noHover);
  const running = useShouldAnimate(ref, { paused: !follow || touch });
  const [rx, ry] = rest;

  useEffect(() => {
    const layer = ref.current;
    const el = light.current;
    const host = layer?.parentElement;
    if (!layer || !el || !host) return;
    let w = layer.clientWidth;
    let h = layer.clientHeight;
    const rtl = getComputedStyle(layer).direction === "rtl";
    const home = () => ({ x: ((rtl ? 100 - rx : rx) / 100) * w, y: (ry / 100) * h });
    let cur = home();
    let target = { ...cur };
    let raf = 0;
    let on = false;
    const write = () => {
      el.style.transform = `translate3d(${cur.x - size / 2}px, ${cur.y - size / 2}px, 0)`;
      el.style.opacity = on ? "1" : "0.75";
    };
    const tick = () => {
      // Critically damped ease toward the target: soft and lagging, no overshoot.
      cur.x += (target.x - cur.x) * 0.12;
      cur.y += (target.y - cur.y) * 0.12;
      write();
      raf = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const go = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    write();
    if (!running) return () => cancelAnimationFrame(raf);
    let rect = host.getBoundingClientRect();
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      on = true;
      target = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      go();
    };
    const enter = (e: PointerEvent) => {
      rect = host.getBoundingClientRect();
      w = layer.clientWidth;
      h = layer.clientHeight;
      move(e);
    };
    const leave = () => {
      on = false;
      target = home();
      go();
    };
    const remeasure = () => {
      rect = host.getBoundingClientRect();
    };
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    window.addEventListener("scroll", remeasure, { passive: true, capture: true });
    return () => {
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      window.removeEventListener("scroll", remeasure, { capture: true });
      cancelAnimationFrame(raf);
    };
  }, [running, size, rx, ry]);

  const k = intensityScale(intensity);
  return (
    <div ref={ref} aria-hidden="true" className={cx("lk-fx-layer", "lk-spotlight", className)} data-still={reduced || undefined} style={{ "--lk-spot-color": color, "--lk-spot-a": Math.min(1, 0.22 * k), ...style } as CSSProperties}>
      <span ref={light} className="lk-spotlight__light" style={{ width: size, height: size }} />
    </div>
  );
}
