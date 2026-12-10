import type { SpringConfig } from "./tokens";

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * Advances a damped spring toward `target` by `dt` seconds (semi-implicit Euler,
 * sub-stepped for stability). Uses the same stiffness/damping/mass as Motion's DOM
 * springs, so a bar growing in WebGL settles exactly like a DOM element would.
 * Returns true while still moving.
 */
export function stepSpring(s: SpringState, target: number, cfg: SpringConfig, dt: number): boolean {
  // After a stalled frame (tab switch, GC) do not explode: cap the step.
  let remaining = Math.min(dt, 1 / 15);
  const h = 1 / 240;
  while (remaining > 0) {
    const step = Math.min(h, remaining);
    const force = -cfg.stiffness * (s.value - target) - cfg.damping * s.velocity;
    s.velocity += (force / cfg.mass) * step;
    s.value += s.velocity * step;
    remaining -= step;
  }
  const moving = Math.abs(s.velocity) > 1e-4 || Math.abs(s.value - target) > 1e-4;
  if (!moving) {
    s.value = target;
    s.velocity = 0;
  }
  return moving;
}
