import { useCallback, useEffect, useLayoutEffect, useRef, useState, version } from "react";

/**
 * Supports both controlled (`value` + `onChange`) and uncontrolled (`defaultValue`) usage.
 * Switching between the two after mount is a bug in the caller; we warn in dev.
 */
export function useControllableState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (next: T) => void,
  name = "component",
): [T, (next: T) => void] {
  const isControlled = value !== undefined;
  const wasControlled = useRef(isControlled);
  if (import.meta.env?.DEV && wasControlled.current !== isControlled) {
    console.warn(`[${name}] switched between controlled and uncontrolled. Pick one for the component's lifetime.`);
    wasControlled.current = isControlled;
  }
  const [internal, setInternal] = useState(defaultValue);
  const current = isControlled ? (value as T) : internal;
  const set = useCallback(
    (next: T) => {
      if (Object.is(next, current)) return;
      if (!isControlled) setInternal(next);
      onChange?.(next);
    },
    [current, isControlled, onChange],
  );
  return [current, set];
}

/**
 * Calls `onReset` when the element's form is reset. Controlled React inputs ignore
 * native form resets, which leaves the UI showing stale values after <button type="reset">.
 */
export function useFormReset(ref: { current: HTMLElement | null }, onReset: () => void) {
  const cb = useRef(onReset);
  cb.current = onReset;
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const handler = () => cb.current();
    form.addEventListener("reset", handler);
    return () => form.removeEventListener("reset", handler);
  }, [ref]);
}

/**
 * The current time, re-read every `intervalMs` while `active`. `null` on the server and
 * before mount, so countdowns never cause a hydration mismatch. (Moved from @aadi-ui/commerce in 2.3.)
 */
export function useNow(intervalMs = 1000, active = true): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs, active]);
  return now;
}

const R19 = +version.split(".")[0]! >= 19;

/** Spread onto an element to make it `inert`; works on React 18 (string attribute) and 19 (boolean). (Moved from @aadi-ui/dating in 2.3.) */
export function inertAttr(on: boolean | undefined): Record<string, unknown> {
  return on ? { inert: R19 ? true : "" } : {};
}

/** useLayoutEffect in the browser, useEffect on the server (no React 18 SSR warning). */
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
