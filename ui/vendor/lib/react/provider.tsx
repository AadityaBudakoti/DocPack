import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { isWebGLAvailable, matchMediaSafe, MEDIA, subscribeMedia } from "@aadi-ui/core";

export type ReducedMotionSetting = "user" | "always" | "never";
export type WebGLSetting = "auto" | "off";

interface Settings {
  reducedMotion: ReducedMotionSetting;
  webgl: WebGLSetting;
}

const SettingsContext = createContext<Settings>({ reducedMotion: "user", webgl: "auto" });

export interface LibProviderProps {
  /** "user" follows the OS setting. "always"/"never" override it (useful for in-app settings and testing). */
  reducedMotion?: ReducedMotionSetting;
  /** "off" forces every WebGL component onto its CSS fallback. */
  webgl?: WebGLSetting;
  /** Your app. */
  children: ReactNode;
}

/**
 * Optional. Components work without it, following OS settings.
 * Also configures Motion so every DOM animation obeys the same setting.
 */
export function LibProvider({ reducedMotion = "user", webgl = "auto", children }: LibProviderProps) {
  const value = useMemo(() => ({ reducedMotion, webgl }), [reducedMotion, webgl]);
  return (
    <SettingsContext.Provider value={value}>
      <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>
    </SettingsContext.Provider>
  );
}

/** SSR-safe media query hook. Server render assumes `false`. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => subscribeMedia(query, cb),
    () => matchMediaSafe(query),
    () => false,
  );
}

/** True when motion should be minimised, combining the provider override with the OS setting. */
export function useReducedMotion(): boolean {
  const { reducedMotion } = useContext(SettingsContext);
  const os = useMedia(MEDIA.reducedMotion);
  if (reducedMotion === "always") return true;
  if (reducedMotion === "never") return false;
  return os;
}

const noopSubscribe = () => () => {};

/** True when WebGL is available and not switched off by the provider. False during SSR. */
export function useWebGL(): boolean {
  const { webgl } = useContext(SettingsContext);
  const available = useSyncExternalStore(noopSubscribe, isWebGLAvailable, () => false);
  return webgl !== "off" && available;
}
