import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { intensityScale, type Intensity } from "../shared";
import "../effects.css";
import "./floating-dock.css";

export interface DockItem {
  /** Stable key. */
  id: string;
  /** Name of the item: the button's accessible name and its tooltip. */
  label: string;
  /** Icon (decorative; the label names it). */
  icon: ReactNode;
  /** Makes the item a link. */
  href?: string;
  /** Called when the item is chosen (button items, or as well as following the link). */
  onSelect?: () => void;
  /** The current page or open app: a dot under it, and aria-current="page". */
  active?: boolean;
}

export interface FloatingDockProps {
  items: DockItem[];
  /** Accessible name of the dock. Default "Dock". */
  "aria-label"?: string;
  /** How much icons grow near the pointer. "subtle" (default) ≈ 1.35×, "medium" ≈ 1.55×, "strong" ≈ 1.8×. */
  intensity?: Intensity;
  /** Resting icon size in px. Default 44 (the touch target size). */
  size?: number;
  /** How far from the pointer icons still grow, in px. Default 130. */
  distance?: number;
  /** "auto" (default) collapses into a single button on narrow or touch screens; "always" / "never" force it. */
  collapse?: "auto" | "always" | "never";
  /** Media query used by collapse="auto". Default "(max-width: 640px), (hover: none)". */
  collapseQuery?: string;
  /** Name of the collapsed button. Default "Open dock" (and "Close dock" while open). */
  menuLabel?: string;
  /** Which way the collapsed menu opens. Default "top" (a dock usually sits at the bottom). */
  menuSide?: "top" | "bottom";
  className?: string;
  style?: CSSProperties;
}

const scaleOf = (i: Intensity) => 1 + 0.35 * (intensityScale(i) * 0.6 + 0.4) ** 1.2;

/**
 * A macOS-style dock. With a fine pointer, icons swell as the pointer passes
 * and their neighbours make room (transforms only, one frame loop that stops
 * when settled). Labels appear as tooltips on hover and keyboard focus.
 * Arrow keys move between items. On narrow or touch screens it collapses into
 * one button that opens the items as a list. Reduce Motion: no magnification.
 */
export function FloatingDock({ items, intensity = "subtle", size = 44, distance = 130, collapse = "auto", collapseQuery = "(max-width: 640px), (hover: none)", menuLabel = "Open dock", menuSide = "top", className, style, ...rest }: FloatingDockProps) {
  const narrow = useMedia(collapseQuery);
  const collapsed = collapse === "always" || (collapse === "auto" && narrow);
  const name = rest["aria-label"] ?? "Dock";
  return collapsed ? (
    <CollapsedDock items={items} name={name} menuLabel={menuLabel} side={menuSide} className={className} style={style} />
  ) : (
    <BarDock items={items} name={name} max={scaleOf(intensity)} size={size} distance={distance} className={className} style={style} />
  );
}

function ItemControl({ item, className, children, onFocus, onBlur, onClick }: { item: DockItem; className: string; children: ReactNode; onFocus?: () => void; onBlur?: () => void; onClick?: () => void }) {
  const common = {
    className,
    "aria-current": item.active ? ("page" as const) : undefined,
    onFocus,
    onBlur,
    onClick: () => {
      item.onSelect?.();
      onClick?.();
    },
  };
  return item.href ? (
    <a href={item.href} {...common}>
      {children}
    </a>
  ) : (
    <button type="button" {...common}>
      {children}
    </button>
  );
}

/** Move focus between the dock's controls with the arrow keys (visual order, so RTL works). */
function arrowNav(e: KeyboardEvent<HTMLElement>, selector: string, axis: "x" | "y") {
  const keys = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  if (![...keys, "Home", "End"].includes(e.key)) return;
  const list = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(selector));
  if (!list.length) return;
  const sorted = axis === "x" ? [...list].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left) : list;
  const i = sorted.indexOf(document.activeElement as HTMLElement);
  let n = i;
  if (e.key === "Home") n = 0;
  else if (e.key === "End") n = sorted.length - 1;
  else if (e.key === keys[0]) n = i <= 0 ? sorted.length - 1 : i - 1;
  else n = i < 0 || i >= sorted.length - 1 ? 0 : i + 1;
  e.preventDefault();
  sorted[n]?.focus();
}

function BarDock({ items, name, max, size, distance, className, style }: { items: DockItem[]; name: string; max: number; size: number; distance: number; className?: string; style?: CSSProperties }) {
  const reduced = useReducedMotion();
  const bar = useRef<HTMLDivElement>(null);
  const st = useRef({ px: null as number | null, k: [] as number[], centers: [] as number[], raf: 0, mid: 0 });

  // One loop eases every icon toward its target scale, then stops.
  const frame = () => {
    const s = st.current;
    s.raf = 0;
    const el = bar.current;
    if (!el) return;
    const lis = Array.from(el.querySelectorAll<HTMLElement>(":scope > ul > .lk-dock__item"));
    if (s.centers.length !== lis.length) return;
    let moving = false;
    const target = s.centers.map((c) => {
      if (s.px === null || reduced) return 1;
      const d = Math.min(1, Math.abs(s.px - c) / distance);
      return 1 + (max - 1) * (Math.cos(d * Math.PI) + 1) / 2;
    });
    const k = target.map((t, i) => {
      const cur = s.k[i] ?? 1;
      const next = cur + (t - cur) * 0.28;
      if (Math.abs(t - next) > 0.002) moving = true;
      return Math.abs(t - next) > 0.002 ? next : t;
    });
    s.k = k;
    // Make room: each icon is pushed by half its own growth plus all growth on one side, centred overall.
    const order = s.centers.map((c, i) => [c, i] as const).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    const extra = k.map((v) => size * (v - 1));
    const total = extra.reduce((a, b) => a + b, 0);
    let acc = 0;
    const shift: number[] = [];
    for (const i of order) {
      shift[i] = acc + extra[i]! / 2 - total / 2;
      acc += extra[i]!;
    }
    lis.forEach((li, i) => {
      li.style.transform = shift[i] ? `translate3d(${shift[i]!.toFixed(2)}px,0,0)` : "";
      const icon = li.querySelector<HTMLElement>(".lk-dock__icon");
      if (icon) icon.style.transform = k[i]! !== 1 ? `scale(${k[i]!.toFixed(4)})` : "";
      li.style.setProperty("--lk-dock-lift", `${(-extra[i]!).toFixed(2)}px`);
    });
    const bg = el.querySelector<HTMLElement>(".lk-dock__bg");
    if (bg && s.mid) {
      (bg.children[0] as HTMLElement).style.transform = total ? `translate3d(${(-total / 2).toFixed(2)}px,0,0)` : "";
      (bg.children[2] as HTMLElement).style.transform = total ? `translate3d(${(total / 2).toFixed(2)}px,0,0)` : "";
      (bg.children[1] as HTMLElement).style.transform = total ? `scaleX(${((s.mid + total) / s.mid).toFixed(4)})` : "";
    }
    if (moving) s.raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!st.current.raf) st.current.raf = requestAnimationFrame(frame);
  };
  // Resting centres, measured with the transforms removed (never from the moving icons).
  const measure = () => {
    const el = bar.current;
    if (!el) return;
    const lis = Array.from(el.querySelectorAll<HTMLElement>(":scope > ul > .lk-dock__item"));
    // offsetLeft ignores transforms, so these are the resting positions (the bar is the offset parent).
    st.current.centers = lis.map((li) => li.offsetLeft + li.offsetWidth / 2);
    st.current.mid = (el.querySelector<HTMLElement>(".lk-dock__bg")?.children[1] as HTMLElement | undefined)?.offsetWidth ?? 0;
  };
  useEffect(() => () => cancelAnimationFrame(st.current.raf), []);
  useEffect(() => {
    st.current.px = null;
    measure();
    kick();
  }, [items.length, size, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <nav className={cx("lk-dock", className)} aria-label={name} style={{ "--lk-dock-size": `${size}px`, ...style } as CSSProperties}>
      <div
        ref={bar}
        className="lk-dock__bar"
        onPointerEnter={(e) => {
          if (e.pointerType === "touch") return;
          measure();
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "touch" || reduced) return;
          const r = e.currentTarget.getBoundingClientRect();
          st.current.px = e.clientX - r.left;
          kick();
        }}
        onPointerLeave={() => {
          st.current.px = null;
          kick();
        }}
        onKeyDown={(e) => arrowNav(e, ".lk-dock__btn", "x")}
      >
        <span className="lk-dock__bg" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <ul className="lk-dock__list">
          {items.map((it, i) => (
            <li key={it.id} className="lk-dock__item">
              <ItemControl
                item={it}
                className="lk-dock__btn"
                onFocus={() => {
                  const el = bar.current;
                  if (!el || reduced) return;
                  let kb = true;
                  try {
                    kb = !!el.querySelector(":focus-visible");
                  } catch {
                    /* treat as keyboard */
                  }
                  if (!kb) return;
                  measure();
                  st.current.px = st.current.centers[i] ?? null;
                  kick();
                }}
                onBlur={() => {
                  st.current.px = null;
                  kick();
                }}
              >
                <span className="lk-dock__icon" aria-hidden="true">
                  {it.icon}
                </span>
                <span className="lk-sr-only">{it.label}</span>
              </ItemControl>
              <span className="lk-dock__label" aria-hidden="true">
                {it.label}
              </span>
              {it.active && <span className="lk-dock__dot" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

function CollapsedDock({ items, name, menuLabel, side, className, style }: { items: DockItem[]; name: string; menuLabel: string; side: "top" | "bottom"; className?: string; style?: CSSProperties }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const firstOpen = useRef(false);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    // Focus the first item so the list can be used straight away from the keyboard.
    if (firstOpen.current) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(".lk-dock__mbtn")?.focus());
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) toggle.current?.focus();
  };
  const t = reduced ? { duration: 0 } : { type: "spring" as const, ...springs.glide };

  return (
    <nav
      ref={root}
      className={cx("lk-dock", "lk-dock--collapsed", className)}
      aria-label={name}
      data-side={side}
      style={style}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close(true);
        } else if (open) arrowNav(e, ".lk-dock__mbtn", "y");
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="lk-dock__toggle"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open ? menuLabel.replace(/^Open\b/, "Close") : menuLabel}
        onClick={(e) => {
          firstOpen.current = e.detail === 0; // keyboard (Enter/Space) opens with focus on the first item
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" data-open={open || undefined}>
          {open ? (
            <path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" />
          ) : (
            <>
              <circle cx="6" cy="6" r="2" />
              <circle cx="12" cy="6" r="2" />
              <circle cx="18" cy="6" r="2" />
              <circle cx="6" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="18" cy="12" r="2" />
              <circle cx="6" cy="18" r="2" />
              <circle cx="12" cy="18" r="2" />
              <circle cx="18" cy="18" r="2" />
            </>
          )}
        </svg>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul key="menu" id={id} className="lk-dock__menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.15 } }}>
            {items.map((it, i) => {
              const n = side === "top" ? items.length - 1 - i : i;
              return (
                <motion.li
                  key={it.id}
                  initial={reduced ? false : { opacity: 0, y: side === "top" ? 10 : -10, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: { ...t, delay: reduced ? 0 : n * 0.03 } }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: reduced ? 0 : 0.12 } }}
                >
                  <ItemControl item={it} className="lk-dock__mbtn" onClick={() => close(false)}>
                    <span className="lk-dock__micon" aria-hidden="true">
                      {it.icon}
                    </span>
                    <span>{it.label}</span>
                  </ItemControl>
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </nav>
  );
}
