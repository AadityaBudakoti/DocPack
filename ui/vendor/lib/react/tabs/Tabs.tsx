import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { useControllableState, useIsoLayoutEffect } from "../hooks";
import { cx } from "../utils";
import "./tabs.css";

type Activation = "automatic" | "manual";

interface TabsContextValue {
  value: string;
  select: (v: string) => void;
  baseId: string;
  activation: Activation;
  reduced: boolean;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabs(part: string): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error(`<${part}> must be rendered inside <Tabs>.`);
  return ctx;
}

/** Values can be any string; DOM ids cannot contain spaces etc. */
const safe = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`);
const tabId = (base: string, v: string) => `${base}-tab-${safe(v)}`;
const panelId = (base: string, v: string) => `${base}-panel-${safe(v)}`;

// ---------------------------------------------------------------------------

export interface TabsProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  /** Value of the selected tab (controlled). */
  value?: string;
  /** Initial value when uncontrolled. */
  defaultValue?: string;
  /** Called with the new value. */
  onValueChange?: (value: string) => void;
  /**
   * "automatic": arrow keys move focus and select (best when panels are cheap).
   * "manual": arrow keys move focus; Enter/Space selects (use when a panel is slow to render).
   */
  activation?: Activation;
  /** A TabList and the TabPanels. */
  children: ReactNode;
}

export function Tabs({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  activation = "automatic",
  className,
  children,
  ...rest
}: TabsProps) {
  const [value, select] = useControllableState(valueProp, defaultValue, onValueChange, "Tabs");
  const baseId = useId().replace(/:/g, "");
  const reduced = useReducedMotion();

  return (
    <TabsContext.Provider value={{ value, select, baseId, activation, reduced }}>
      <div className={cx("lk-tabs", className)} {...rest}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

// ---------------------------------------------------------------------------

export interface TabListProps extends HTMLAttributes<HTMLDivElement> {
  /** Glass track for use over imagery or colour. Default is a solid fill for plain surfaces. */
  glass?: boolean;
  /** Required unless `aria-labelledby` is set: screen readers announce it on entry. */
  "aria-label"?: string;
  /** The Tab buttons. */
  children: ReactNode;
}

export function TabList({ glass = false, className, children, onKeyDown, ...rest }: TabListProps) {
  const { activation, select, value, reduced } = useTabs("TabList");
  const ref = useRef<HTMLDivElement>(null);

  const label = rest["aria-label"];
  const labelledBy = rest["aria-labelledby"];
  useEffect(() => {
    if (import.meta.env?.DEV && !label && !labelledBy) {
      console.warn("[TabList] add aria-label or aria-labelledby describing the group of tabs.");
    }
  }, [label, labelledBy]);

  // Roving tabindex safety net: if the selected value matches no enabled tab,
  // keyboard users would have no way into the list. Make the first enabled tab reachable.
  useIsoLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    if (!list.querySelector('[role="tab"][tabindex="0"]')) {
      const first = list.querySelector<HTMLElement>('[role="tab"]:not([aria-disabled="true"])');
      if (first) {
        first.tabIndex = 0;
        if (import.meta.env?.DEV && value) console.warn(`[Tabs] value "${value}" matches no enabled <Tab>.`);
      }
    }
  });

  // Edge fades (and, on pointer devices, scroll arrows) only where more tabs are hidden.
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const update = () => {
      const max = list.scrollWidth - list.clientWidth;
      const pos = Math.abs(list.scrollLeft); // negative in RTL
      const start = pos > 1;
      const end = max - pos > 1;
      list.toggleAttribute("data-fade-start", start);
      list.toggleAttribute("data-fade-end", end);
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    update();
    list.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : undefined;
    ro?.observe(list);
    return () => {
      list.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, []);

  const scrollByPage = (toEnd: boolean) => {
    const list = ref.current;
    if (!list) return;
    const rtl = getComputedStyle(list).direction === "rtl";
    const d = list.clientWidth * 0.7 * (toEnd ? 1 : -1) * (rtl ? -1 : 1);
    list.scrollBy({ left: d, behavior: reduced ? "auto" : "smooth" });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = ref.current;
    if (!list) return;
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([aria-disabled="true"])'));
    if (!tabs.length) return;
    const current = tabs.indexOf(document.activeElement as HTMLElement);
    const rtl = getComputedStyle(list).direction === "rtl";
    let next = -1;
    switch (e.key) {
      case "ArrowRight": next = current + (rtl ? -1 : 1); break;
      case "ArrowLeft": next = current + (rtl ? 1 : -1); break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    e.preventDefault();
    next = (next + tabs.length) % tabs.length; // wrap around
    const target = tabs[next]!;
    target.focus();
    if (activation === "automatic") {
      const v = target.dataset.value;
      if (v !== undefined) select(v);
    }
  };

  return (
    <div className="lk-tabs__bar">
      <motion.div
        ref={ref}
        role="tablist"
        aria-orientation="horizontal"
        layoutScroll
        className={cx("lk-tabs__list", glass && "lk-glass", className)}
        onKeyDown={handleKeyDown}
        {...(rest as object)}
      >
        {children}
      </motion.div>
      {/* Mouse-only helpers: keyboard users already move with arrow keys, so these
          stay out of the tab order and the accessibility tree. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="lk-tabs__arrow lk-glass"
        data-side="start"
        data-visible={edges.start || undefined}
        onClick={() => scrollByPage(false)}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="lk-tabs__arrow lk-glass"
        data-side="end"
        data-visible={edges.end || undefined}
        onClick={() => scrollByPage(true)}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

export interface TabProps extends Omit<HTMLAttributes<HTMLButtonElement>, "onSelect"> {
  /** Value that selects this tab; matches a TabPanel's `value`. */
  value: string;
  /** Disables the control: not focusable or clickable, shown dimmed. */
  disabled?: boolean;
  /** Tab label. */
  children: ReactNode;
}

export function Tab({ value, disabled = false, className, children, onClick, ...rest }: TabProps) {
  const { value: selectedValue, select, baseId, reduced } = useTabs("Tab");
  const selected = value === selectedValue;
  const ref = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const pid = panelId(baseId, value);

  // Tabs are often used as a filter with no <TabPanel>. Pointing aria-controls at a
  // missing id is invalid ARIA (and fails audits), so only link a panel that exists.
  const [hasPanel, setHasPanel] = useState(false);
  useIsoLayoutEffect(() => {
    const exists = !!document.getElementById(pid);
    if (exists !== hasPanel) setHasPanel(exists);
  });

  // Bring the newly selected tab into view inside a scrolling list,
  // without scrolling the page itself (scrollIntoView would).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!selected) return;
    const el = ref.current;
    const list = el?.parentElement;
    if (!el || !list || list.scrollWidth <= list.clientWidth) return;
    // Rect-based maths works in both LTR and RTL (scrollLeft is negative in RTL).
    const pad = 16;
    const er = el.getBoundingClientRect();
    const lr = list.getBoundingClientRect();
    const before = er.left - lr.left - pad;
    const after = er.right - lr.right + pad;
    const delta = before < 0 ? before : after > 0 ? after : 0;
    if (delta) list.scrollBy({ left: delta, behavior: reduced ? "auto" : "smooth" });
  }, [selected, reduced]);

  const handleClick = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (!e.defaultPrevented && !disabled) select(value);
    },
    [disabled, onClick, select, value],
  );

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      id={tabId(baseId, value)}
      aria-controls={hasPanel || !selected ? pid : undefined}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      tabIndex={selected && !disabled ? 0 : -1}
      data-value={value}
      data-selected={selected || undefined}
      className={cx("lk-tabs__tab lk-focusable", className)}
      onClick={handleClick}
      {...rest}
    >
      {selected && (
        <motion.span
          layoutId={`${baseId}-thumb`}
          className="lk-tabs__thumb"
          transition={reduced ? { duration: 0 } : { type: "spring", ...springs.glide }}
          aria-hidden="true"
        />
      )}
      <span className="lk-tabs__label">{children}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  /** Value of the Tab that shows this panel. */
  value: string;
  /** Keep the panel in the DOM while hidden (preserves form state, video position, etc.). */
  keepMounted?: boolean;
  /** Panel content. */
  children: ReactNode;
}

export function TabPanel({ value, keepMounted = false, className, children, ...rest }: TabPanelProps) {
  const { value: selectedValue, baseId, reduced } = useTabs("TabPanel");
  const selected = value === selectedValue;
  if (!selected && !keepMounted) return null;

  return (
    <motion.div
      key={selected ? "on" : "off"}
      role="tabpanel"
      id={panelId(baseId, value)}
      aria-labelledby={tabId(baseId, value)}
      hidden={!selected}
      tabIndex={0}
      className={cx("lk-tabs__panel lk-focusable", className)}
      initial={reduced || !selected ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
      {...(rest as object)}
    >
      {children}
    </motion.div>
  );
}
