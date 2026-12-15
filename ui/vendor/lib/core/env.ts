/**
 * Environment detection. Every function is safe to call during SSR
 * (returns the conservative answer when `window` is missing).
 */

const isBrowser = (): boolean =>
  typeof window !== "undefined" && typeof document !== "undefined";

export function matchMediaSafe(query: string): boolean {
  if (!isBrowser() || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(query).matches;
}

/** Subscribe to a media query. Returns an unsubscribe function. */
export function subscribeMedia(query: string, cb: (matches: boolean) => void): () => void {
  if (!isBrowser() || typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(query);
  const handler = (e: MediaQueryListEvent) => cb(e.matches);
  // Safari < 14 only has addListener.
  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }
  mql.addListener(handler);
  return () => mql.removeListener(handler);
}

/**
 * True when motion should be minimised right now, for imperative code outside React
 * (scrolling, fly-to animations, haptics): the OS setting, or `data-lk-motion="reduce"`
 * on <html> (set it to mirror an in-app setting). Inside components use `useReducedMotion()`.
 */
export function prefersReducedMotion(): boolean {
  if (!isBrowser()) return false;
  return document.documentElement.dataset.lkMotion === "reduce" || matchMediaSafe("(prefers-reduced-motion: reduce)");
}

export const MEDIA = {
  reducedMotion: "(prefers-reduced-motion: reduce)",
  reducedTransparency: "(prefers-reduced-transparency: reduce)",
  /** True on devices whose primary pointer cannot hover (phones, most tablets). */
  noHover: "(hover: none)",
  dark: "(prefers-color-scheme: dark)",
} as const;

let webglCache: boolean | undefined;

/**
 * True if a WebGL context can be created. The probe context is released
 * immediately so it does not count against the browser's context limit
 * (Chrome allows ~16 live contexts before it starts killing old ones).
 */
export function isWebGLAvailable(): boolean {
  if (!isBrowser()) return false;
  if (webglCache !== undefined) return webglCache;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl2") as WebGL2RenderingContext | null) ??
      (canvas.getContext("webgl") as WebGLRenderingContext | null);
    webglCache = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}

/** Cap device pixel ratio: 3x screens cost 2.25x the pixels of 2x for no visible gain on soft gradients. */
export function cappedDpr(max = 2): number {
  if (!isBrowser()) return 1;
  return Math.min(window.devicePixelRatio || 1, max);
}
