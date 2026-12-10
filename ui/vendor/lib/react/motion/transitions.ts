import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useReducedMotion } from "../provider";

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

/**
 * Runs a state update inside the browser's View Transitions API so the change
 * cross-fades and any elements sharing a `view-transition-name` morph between
 * their old and new positions. Falls back to a plain update where unsupported
 * (Firefox before 2025, older Safari) or when motion is reduced.
 */
export function useViewTransition() {
  const reduced = useReducedMotion();
  return useCallback(
    (update: () => void) => {
      const d = typeof document !== "undefined" ? (document as DocWithVT) : null;
      if (!d?.startViewTransition || reduced || d.visibilityState !== "visible") {
        update();
        return;
      }
      d.startViewTransition(() => flushSync(update));
    },
    [reduced],
  );
}

/**
 * Which of the given section ids is currently being read (the last one whose
 * top has passed `offset` px from the top of the viewport). For "On this page"
 * lists. Returns null until the first section is reached.
 */
export function useScrollSpy(ids: string[], offset = 120): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  const raf = useRef(0);
  useEffect(() => {
    const compute = () => {
      raf.current = 0;
      let cur: string | null = null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - offset <= 0) cur = id;
      }
      // At the very bottom, the last section wins even if it's short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && ids.length) cur = ids[ids.length - 1]!;
      setActive(cur ?? ids[0] ?? null);
    };
    const on = () => {
      if (!raf.current) raf.current = requestAnimationFrame(compute);
    };
    compute();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf.current);
    };
  }, [key, offset]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}
