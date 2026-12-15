/**
 * Haptics shared by every package (moved here from @aadi-ui/social in 2.3; @aadi-ui/social
 * re-exports the same functions, so the bridge set in one place works everywhere).
 */
import { prefersReducedMotion } from "./env";

export type HapticKind = "light" | "medium" | "heavy" | "selection" | "success" | "warning" | "error";

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  selection: 5,
  medium: 14,
  heavy: 24,
  success: [10, 40, 14],
  warning: [16, 60, 16],
  error: [20, 40, 20, 40, 20],
};

type Bridge = (kind: HapticKind) => void;
let bridge: Bridge | null = null;

/**
 * Connect real haptics from a native shell (Capacitor, React Native WebView…).
 * Safari on iPhone has no web vibration, so without a bridge iOS stays silent.
 */
export function setHapticBridge(fn: Bridge | null) {
  bridge = fn;
}

/** Fire a haptic tap. Respects reduced motion; never throws. */
export function haptic(kind: HapticKind = "light") {
  try {
    if (bridge) return bridge(kind);
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    if (prefersReducedMotion()) return;
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* some browsers throw before a user gesture */
  }
}
