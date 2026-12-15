/**
 * Design tokens shared by every target (DOM, vanilla Three.js, R3F).
 * Springs are expressed as physical parameters so the same feel can be
 * reproduced by Motion (DOM) and by our own integrator (3D).
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

export const springs = {
  /** Press / release feedback. Fast, no visible overshoot. */
  press: { stiffness: 600, damping: 38, mass: 0.6 },
  /** Moving selection indicators (tabs, segmented controls). Slight settle. */
  glide: { stiffness: 420, damping: 36, mass: 0.9 },
  /** Pointer-follow effects (tilt, parallax). Soft and lagging. */
  follow: { stiffness: 180, damping: 22, mass: 0.8 },
  /** Large surfaces entering or leaving (sheets, dialogs). */
  surface: { stiffness: 300, damping: 32, mass: 1 },
} as const satisfies Record<string, SpringConfig>;

export type SpringName = keyof typeof springs;

/** Gradient palettes, in linear-ish sRGB hex. First colour is the base. */
export const gradientPalettes = {
  aurora: ["#0b1a3a", "#2f6bff", "#9b5cff", "#ff6fb1", "#ffd6a5"],
  dusk: ["#1a0f2e", "#5b2a86", "#d6457a", "#ff9e6d", "#ffe3b3"],
  sea: ["#04202c", "#0a6e8a", "#29b6c5", "#8fe3cf", "#e9fff9"],
  graphite: ["#0d0f12", "#2a2f38", "#4d5666", "#9aa3b2", "#e6e9ef"],
  /** Media kit (7a): late-night reds and ambers. */
  ember: ["#150a12", "#5c1435", "#c2305a", "#f06e5a", "#ffd0a6"],
} as const;

export type GradientPaletteName = keyof typeof gradientPalettes;
export type GradientColors = readonly [string, string, string, string, string];

export function hexToRgb01(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    throw new Error(`Invalid hex colour: "${hex}". Use #rgb or #rrggbb.`);
  }
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** A CSS-only approximation of a palette, used before WebGL draws and as its fallback. */
export function paletteToCssFallback(colors: GradientColors): string {
  const [base, a, b, c, d] = colors;
  return [
    `radial-gradient(60% 80% at 15% 20%, ${a} 0%, transparent 70%)`,
    `radial-gradient(55% 70% at 85% 25%, ${b} 0%, transparent 70%)`,
    `radial-gradient(70% 70% at 70% 90%, ${c} 0%, transparent 70%)`,
    `radial-gradient(50% 60% at 20% 95%, ${d} 0%, transparent 70%)`,
    base,
  ].join(", ");
}
