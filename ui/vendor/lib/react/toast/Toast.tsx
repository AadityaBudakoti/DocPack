import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import "./toast.css";

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
  /** Pass the same id again to update a toast in place (e.g. "Uploading…" → "Uploaded"). */
  id?: string;
  title: string;
  description?: string;
  kind?: ToastKind;
  action?: { label: string; onClick: () => void };
  /**
   * ms before auto-dismiss. Default 5000, errors 8000.
   * Toasts with an action never auto-dismiss by default: people need time to use it.
   */
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastOptions, "id" | "title" | "kind">> {
  description?: string;
  action?: ToastOptions["action"];
  duration: number;
  createdAt: number;
}

interface ToastApi {
  toast: (opts: ToastOptions) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast() must be used inside <ToastProvider>.");
  return ctx;
}

const KIND_TONE: Record<ToastKind, Tone> = { info: "blue", success: "green", warning: "orange", error: "red" };
const MAX = 5;
let seq = 0;

export interface ToastProviderProps {
  /** Your app; call `useToast()` inside it. */
  children: ReactNode;
  /** How many toasts show stacked before the rest are dropped (oldest first). */
  max?: number;
  /** Keyboard shortcut that moves focus to the notifications. Default F8. */
  hotkey?: string;
}

export function ToastProvider({ children, max = MAX, hotkey = "F8" }: ToastProviderProps) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [announce, setAnnounce] = useState({ polite: "", assertive: "" });
  const [mounted, setMounted] = useState(false);
  const regionRef = useRef<HTMLElement>(null);
  useEffect(() => setMounted(true), []); // portal target only exists on the client

  const dismiss = useCallback((id: string) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (opts: ToastOptions) => {
      const id = opts.id ?? `toast-${++seq}`;
      const kind = opts.kind ?? "info";
      const duration = opts.duration ?? (opts.action ? Infinity : kind === "error" ? 8000 : 5000);
      const item: ToastItem = { id, title: opts.title, description: opts.description, kind, action: opts.action, duration, createdAt: Date.now() };
      setItems((list) => {
        const existing = list.findIndex((t) => t.id === id);
        if (existing >= 0) {
          const next = list.slice();
          next[existing] = item;
          return next;
        }
        return [...list, item].slice(-max);
      });
      // Announce through persistent live regions: a live region inserted together with
      // its text is often not read at all. Clear first so a repeated message re-announces.
      const text = [opts.title, opts.description].filter(Boolean).join(". ");
      const channel = kind === "error" ? "assertive" : "polite";
      setAnnounce((a) => ({ ...a, [channel]: "" }));
      requestAnimationFrame(() => setAnnounce((a) => ({ ...a, [channel]: text })));
      return id;
    },
    [max],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === hotkey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const first = regionRef.current?.querySelector<HTMLElement>("button");
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted &&
        createPortal(
          <>
            <div className="lk-sr-only" aria-live="polite" aria-atomic="true">{announce.polite}</div>
            <div className="lk-sr-only" aria-live="assertive" aria-atomic="true">{announce.assertive}</div>
            <ToastRegion regionRef={regionRef} items={items} dismiss={dismiss} hotkey={hotkey} />
          </>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

// ---------------------------------------------------------------------------

const STEP = 84; // card height (76, text is clamped) + gap

function ToastRegion({
  regionRef,
  items,
  dismiss,
  hotkey,
}: {
  regionRef: Ref<HTMLElement>;
  items: ToastItem[];
  dismiss: (id: string) => void;
  hotkey: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [hiddenTab, setHiddenTab] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const onVis = () => setHiddenTab(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (!items.length) setExpanded(false);
  }, [items.length]);

  // Timers pause while the user is reading (hover/focus) or not looking (tab hidden).
  const paused = expanded || hiddenTab;
  const ordered = items.slice().reverse(); // newest first

  return (
    <section
      ref={regionRef}
      className="lk-toasts"
      aria-label={`Notifications (${hotkey})`}
      data-expanded={expanded || undefined}
      onPointerEnter={() => setExpanded(true)}
      onPointerLeave={() => setExpanded(false)}
      onFocus={() => setExpanded(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setExpanded(false);
      }}
    >
      {/* The list grows when expanded so the pointer stays inside while moving up the stack. */}
      <ol
        className="lk-toasts__list"
        style={{ height: items.length ? (expanded ? items.length * STEP - 8 : 76 + Math.min(items.length - 1, 2) * 10) : 0 }}
      >
        <AnimatePresence initial={false}>
          {ordered.map((t, i) => (
            <ToastCard key={t.id} item={t} index={i} expanded={expanded} paused={paused} reduced={reduced} onDismiss={() => dismiss(t.id)} />
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

function ToastCard({
  item,
  index,
  expanded,
  paused,
  reduced,
  onDismiss,
}: {
  item: ToastItem;
  index: number;
  expanded: boolean;
  paused: boolean;
  reduced: boolean;
  onDismiss: () => void;
}) {
  const remaining = useRef(item.duration);
  const startedAt = useRef(0);

  // Reset the clock when the toast is updated in place.
  useEffect(() => {
    remaining.current = item.duration;
  }, [item.createdAt, item.duration]);

  useEffect(() => {
    if (paused || !Number.isFinite(remaining.current)) return;
    startedAt.current = Date.now();
    const t = window.setTimeout(onDismiss, Math.max(0, remaining.current));
    return () => {
      window.clearTimeout(t);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [paused, item.createdAt, onDismiss]);

  const hidden = !expanded && index > 2;
  // Collapsed: a deck. Expanded: a list. Measured layout is not needed for fixed-height cards.
  const collapsedY = index * -10;
  const expandedY = index * -STEP;

  return (
    <motion.li
      layout={!reduced}
      className="lk-toast lk-glass"
      data-tone={KIND_TONE[item.kind]}
      data-kind={item.kind}
      style={{ zIndex: 100 - index }}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.96 }}
      animate={{
        opacity: hidden ? 0 : 1,
        y: expanded ? expandedY : collapsedY,
        scale: expanded ? 1 : 1 - index * 0.05,
      }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
      transition={reduced ? { duration: 0.15 } : { type: "spring", ...springs.surface }}
      aria-hidden={hidden || undefined}
      drag={reduced ? false : "x"}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={(_, info: PanInfo) => {
        if (Math.abs(info.offset.x) > 100 || Math.abs(info.velocity.x) > 700) onDismiss();
      }}
    >
      <span className="lk-toast__icon" aria-hidden="true">
        <KindIcon kind={item.kind} />
      </span>
      <div className="lk-toast__text">
        <p className="lk-toast__title">{item.title}</p>
        {item.description && <p className="lk-toast__desc">{item.description}</p>}
      </div>
      {item.action && (
        <button
          type="button"
          className="lk-toast__action lk-focusable"
          tabIndex={hidden ? -1 : undefined}
          onClick={() => {
            item.action!.onClick();
            onDismiss();
          }}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        className="lk-toast__close lk-focusable"
        aria-label={`Dismiss: ${item.title}`}
        tabIndex={hidden ? -1 : undefined}
        onClick={onDismiss}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
      </button>
    </motion.li>
  );
}

function KindIcon({ kind }: { kind: ToastKind }) {
  const common = { viewBox: "0 0 20 20", fill: "currentColor" } as const;
  if (kind === "success")
    return <svg {...common}><path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm4.1 6.3-4.9 5.6a.9.9 0 0 1-1.3.05L5.9 11.4a.9.9 0 1 1 1.3-1.3l1.3 1.3 4.3-4.8a.9.9 0 1 1 1.3 1.2Z" /></svg>;
  if (kind === "error" || kind === "warning")
    return <svg {...common}><path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-.9 4.6a.9.9 0 0 1 1.8 0v4.6a.9.9 0 0 1-1.8 0V6.1ZM10 14.9a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Z" /></svg>;
  return <svg {...common}><path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm0 3.6a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Zm1 9.2a.9.9 0 0 1-1.8 0V9.6a.9.9 0 0 1 1.8 0v4.7Z" /></svg>;
}

