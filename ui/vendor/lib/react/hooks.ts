import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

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

/** useLayoutEffect in the browser, useEffect on the server (no React 18 SSR warning). */
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
