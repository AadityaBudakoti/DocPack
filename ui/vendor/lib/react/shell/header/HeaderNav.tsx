import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, useElementWidth, type Size } from "../internal";
import { useShell } from "../app-shell/context";
import { SideSheet } from "../side-sheet/SideSheet";
import { Collapsible } from "../accordion/Accordion";
import "./header.css";

export interface HeaderMenuLink {
  /** Visible text. */
  label: string;
  /** Link target. */
  href?: string;
  /** Second line in the mega menu. */
  description?: string;
  /** Icon in a tinted tile. */
  icon?: ReactNode;
  /** Click handler (client routing: call `preventDefault`). */
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
}

export interface HeaderMenuColumn {
  /** Column heading. */
  title?: string;
  links: HeaderMenuLink[];
}

export interface HeaderLink {
  /** Unique id; the `value` of the current page. */
  id: string;
  /** Visible text. */
  label: string;
  /** Link target (for plain links). */
  href?: string;
  /** Click handler for plain links. */
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Columns of links: the item becomes a disclosure button that opens a mega-menu panel. */
  menu?: HeaderMenuColumn[];
  /** Custom panel content instead of (or after) `menu` columns, e.g. a featured card. */
  panel?: ReactNode;
}

export interface HeaderNavProps {
  /** Logo or product name at the start (make it a link to home). */
  logo?: ReactNode;
  /** Top-level links and menus. */
  links?: HeaderLink[];
  /** Id of the current page's link (controlled). Marked with aria-current="page". */
  value?: string;
  /** Initial current link when uncontrolled. */
  defaultValue?: string;
  /** Called when a top-level or menu link is chosen. */
  onValueChange?: (id: string) => void;
  /** Buttons at the end (search, notifications, account). Stay visible on mobile; keep them few. */
  actions?: ReactNode;
  /** Mobile menu drawer state (controlled). */
  open?: boolean;
  /** Initial mobile menu state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the mobile menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Below this width (px) of the header itself, links move into a drawer behind a menu button (default 768). */
  breakpoint?: number;
  /** scroll (default): transparent at the top, frosted glass once content scrolls under it. always / never. */
  glass?: "scroll" | "always" | "never";
  /** Stick to the top when used on its own (inside `AppShell` the shell makes it sticky). */
  sticky?: boolean;
  /** Accessible name of the navigation landmark (default "Main"). */
  label?: string;
  /** sm 44px, md 52px (default), lg 64px bar height. */
  size?: Size;
  className?: string;
}

/**
 * Top navigation: logo, links, mega-menu panels, actions, and a mobile drawer. Menus follow the WAI-ARIA
 * disclosure navigation pattern (buttons with aria-expanded showing lists of links), not role=menu,
 * so links behave like links. Esc closes and returns focus; ← → move along the top level.
 */
export function HeaderNav({
  logo,
  links = [],
  value,
  defaultValue,
  onValueChange,
  actions,
  open,
  defaultOpen = false,
  onOpenChange,
  breakpoint = 768,
  glass = "scroll",
  sticky = false,
  label = "Main",
  size = "md",
  className,
}: HeaderNavProps) {
  const shell = useShell();
  const reduced = useReducedMotion();
  const [current, setCurrent] = useControllableState<string | undefined>(value, defaultValue, onValueChange as ((v: string | undefined) => void) | undefined, "HeaderNav");
  const [menuOpen, setMenuOpen] = useControllableState(open, defaultOpen, onOpenChange, "HeaderNav");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const width = useElementWidth(ref);
  const compact = width !== null && width < breakpoint;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  // Scroll-aware background: listen to the shell's scrolling main area, or the window.
  useEffect(() => {
    if (glass !== "scroll") return;
    const el = shell?.getScrollElement() ?? null;
    const read = () => setScrolled((el ? el.scrollTop : window.scrollY) > 2);
    read();
    const target: HTMLElement | Window = el ?? window;
    target.addEventListener("scroll", read, { passive: true });
    return () => target.removeEventListener("scroll", read);
  }, [glass, shell]);

  // Close an open panel on outside pointer press.
  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setExpanded(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [expanded]);

  useEffect(() => {
    if (compact) setExpanded(null);
  }, [compact]);

  const choose = (id: string) => {
    setCurrent(id);
    setExpanded(null);
    setMenuOpen(false);
  };

  const onTopKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const t = e.target as HTMLElement;
    if (!t.classList.contains("lk-hnav__top")) return;
    const tops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(":scope > li > .lk-hnav__top"));
    const i = tops.indexOf(t);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    let n = -1;
    if (e.key === fwd) n = (i + 1) % tops.length;
    else if (e.key === back) n = (i - 1 + tops.length) % tops.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tops.length - 1;
    else if (e.key === "ArrowDown" && t.getAttribute("aria-expanded") === "true") {
      e.preventDefault();
      document.getElementById(t.getAttribute("aria-controls") ?? "")?.querySelector<HTMLElement>("a")?.focus();
      return;
    }
    if (n < 0) return;
    e.preventDefault();
    tops[n]?.focus();
  };

  const scrolledLook = glass === "always" || (glass === "scroll" && scrolled);
  const showSidebarBtn = !!shell?.hasSidebar && !!shell.compact;

  const panelLinks = (l: HeaderLink, onPick: () => void) => (
    <>
      {l.menu?.map((col, ci) => (
        <div key={ci} className="lk-hnav__col">
          {col.title && (
            <p className="lk-hnav__coltitle" id={`${uid}-${l.id}-c${ci}`}>
              {col.title}
            </p>
          )}
          <ul className="lk-hnav__collist" aria-labelledby={col.title ? `${uid}-${l.id}-c${ci}` : undefined}>
            {col.links.map((m, mi) => (
              <li key={mi}>
                <a
                  className="lk-hnav__mlink"
                  href={m.href}
                  onClick={(e) => {
                    m.onClick?.(e);
                    onPick();
                  }}
                >
                  {m.icon != null && (
                    <span className="lk-hnav__micon" aria-hidden="true">
                      {m.icon}
                    </span>
                  )}
                  <span className="lk-hnav__mtext">
                    <span className="lk-hnav__mlabel">{m.label}</span>
                    {m.description && <span className="lk-hnav__mdesc">{m.description}</span>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {l.panel != null && <div className="lk-hnav__custom">{l.panel}</div>}
    </>
  );

  return (
    <header
      ref={ref}
      className={cx("lk-hnav", className)}
      data-size={size}
      data-scrolled={scrolledLook || undefined}
      data-sticky={(sticky && !shell) || undefined}
      data-compact={compact || undefined}
      data-still={reduced || undefined}
    >
      <div className="lk-hnav__bar">
        {showSidebarBtn && (
          <button
            type="button"
            className="lk-hnav__iconbtn"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            aria-expanded={shell!.navOpen}
            aria-controls={shell!.navId}
            onClick={() => shell!.setNavOpen(true)}
          >
            {Icon.sidebar()}
          </button>
        )}
        {logo != null && <div className="lk-hnav__logo">{logo}</div>}
        {!compact && links.length > 0 && (
          <nav className="lk-hnav__nav" aria-label={label}>
            <ul className="lk-hnav__links" onKeyDown={onTopKey}>
              {links.map((l) => {
                const hasPanel = !!(l.menu?.length || l.panel != null);
                const isOpen = expanded === l.id;
                const panelId = `${uid}-p-${l.id}`;
                const inMenu = l.menu?.some((c) => c.links.length) && current === l.id;
                return (
                  <li
                    key={l.id}
                    className="lk-hnav__li"
                    onBlur={(e) => {
                      if (isOpen && !e.currentTarget.contains(e.relatedTarget as Node | null)) setExpanded(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && isOpen) {
                        e.preventDefault();
                        e.stopPropagation();
                        setExpanded(null);
                        (e.currentTarget.querySelector(".lk-hnav__top") as HTMLElement | null)?.focus();
                      }
                    }}
                    onPointerEnter={(e) => {
                      // Like a macOS menu bar: once one panel is open, hovering another top item switches to it.
                      if (e.pointerType === "mouse" && expanded && expanded !== l.id) setExpanded(hasPanel ? l.id : null);
                    }}
                  >
                    {hasPanel ? (
                      <button
                        type="button"
                        className="lk-hnav__top"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        data-current={inMenu || undefined}
                        onClick={() => setExpanded(isOpen ? null : l.id)}
                      >
                        {l.label}
                        <span className="lk-hnav__chev" aria-hidden="true">
                          {Icon.chevronDown()}
                        </span>
                      </button>
                    ) : (
                      <a
                        className="lk-hnav__top"
                        href={l.href}
                        aria-current={current === l.id ? "page" : undefined}
                        onClick={(e) => {
                          l.onClick?.(e);
                          choose(l.id);
                        }}
                      >
                        {l.label}
                      </a>
                    )}
                    {hasPanel && (
                      <div id={panelId} className="lk-hnav__panel" data-open={isOpen || undefined} hidden={!isOpen}>
                        <div className="lk-hnav__panelin">{panelLinks(l, () => choose(l.id))}</div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <div className="lk-hnav__spacer" />
        {actions != null && <div className="lk-hnav__actions">{actions}</div>}
        {compact && links.length > 0 && (
          <button
            type="button"
            className="lk-hnav__iconbtn"
            aria-label="Menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            {Icon.menu()}
          </button>
        )}
      </div>
      {compact && links.length > 0 && (
        <SideSheet open={menuOpen} onOpenChange={setMenuOpen} title="Menu" side="end" size="sm" className="lk-hnav-sheet">
          <nav aria-label={label}>
            <ul className="lk-hnav__mlist">
              {links.map((l) =>
                l.menu?.length || l.panel != null ? (
                  <li key={l.id}>
                    <Collapsible trigger={l.label} className="lk-hnav__mgroup">
                      <div className="lk-hnav__mpanel">{panelLinks(l, () => choose(l.id))}</div>
                    </Collapsible>
                  </li>
                ) : (
                  <li key={l.id}>
                    <a
                      className="lk-hnav__mrow"
                      href={l.href}
                      aria-current={current === l.id ? "page" : undefined}
                      onClick={(e) => {
                        l.onClick?.(e);
                        choose(l.id);
                      }}
                    >
                      {l.label}
                    </a>
                  </li>
                ),
              )}
            </ul>
          </nav>
        </SideSheet>
      )}
    </header>
  );
}
