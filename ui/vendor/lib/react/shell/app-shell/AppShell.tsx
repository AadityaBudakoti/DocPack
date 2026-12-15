import { useId, useMemo, useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { useControllableState, useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { useElementWidth } from "../internal";
import { ShellContext } from "./context";
import "./app-shell.css";

export interface AppShellProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Top bar, usually `<HeaderNav>`. Sticks to the top. */
  header?: ReactNode;
  /** Side navigation, usually `<SidebarNav>`. Sticks below the header; becomes a drawer when narrow. */
  sidebar?: ReactNode;
  /** Optional secondary column at the end (details, activity). Moves under the main content when narrow. */
  aside?: ReactNode;
  /** Accessible name of the aside landmark (default "Details"). */
  asideLabel?: string;
  /** Page-level banner above the header (`<Banner>`). */
  banner?: ReactNode;
  /** Main content. */
  children: ReactNode;
  /** Below this width (px) of the shell itself, the sidebar turns into a drawer and the aside stacks (default 768). */
  breakpoint?: number;
  /**
   * Fill the parent's height and scroll the main area inside (app windows, embedded previews).
   * Default false: the page scrolls, with the header and sidebar sticky.
   */
  fill?: boolean;
  /** Mobile navigation drawer state (controlled). */
  open?: boolean;
  /** Initial drawer state when uncontrolled (default false). */
  defaultOpen?: boolean;
  /** Called when the drawer opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Text of the skip link, the first Tab stop (default "Skip to content"). */
  skipLinkLabel?: string;
  /**
   * Element for the content area. "main" (default) is the page's main landmark. Use "div" when the shell
   * is embedded in a page that already has a <main> (docs, previews, a panel inside another app).
   */
  mainElement?: "main" | "div";
  /** Id of the main element (default generated); the skip link targets it. */
  mainId?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Page layout: header, sidebar, main and an optional aside, with sticky regions and a skip link.
 * Layout switches on the shell's own width (not the window's), so it also works inside panels and previews.
 */
export function AppShell({
  header,
  sidebar,
  aside,
  asideLabel = "Details",
  banner,
  children,
  breakpoint = 768,
  fill = false,
  open,
  defaultOpen = false,
  onOpenChange,
  skipLinkLabel = "Skip to content",
  mainId,
  mainElement = "main",
  className,
  style,
  ...rest
}: AppShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const Main = mainElement;
  const width = useElementWidth(root);
  const compact = width !== null && width < breakpoint;
  const [navOpen, setNavOpen] = useControllableState(open, defaultOpen, onOpenChange, "AppShell");
  const genId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = mainId ?? `${genId}-main`;
  const navId = `${genId}-nav`;

  // Expose the header's height so the sidebar can stick right below it.
  useIsoLayoutEffect(() => {
    const h = headerRef.current;
    const r = root.current;
    if (!h || !r) return;
    const set = () => r.style.setProperty("--lk-shell-header-h", `${Math.round(h.getBoundingClientRect().height)}px`);
    set();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(set);
    ro.observe(h);
    return () => ro.disconnect();
  }, [header]);

  const ctx = useMemo(
    () => ({ compact, navOpen: compact && navOpen, setNavOpen, hasSidebar: !!sidebar, getScrollElement: () => (fill ? mainRef.current : null), navId }),
    [compact, navOpen, setNavOpen, sidebar, fill, navId],
  );

  return (
    <ShellContext.Provider value={ctx}>
      <div ref={root} className={cx("lk-shell", className)} data-compact={compact || undefined} data-fill={fill || undefined} data-has-aside={aside != null || undefined} style={style} {...rest}>
        <a
          className="lk-shell__skip"
          href={`#${id}`}
          onClick={(e) => {
            // Don't touch the URL (hash routers); just move focus.
            e.preventDefault();
            mainRef.current?.focus();
            mainRef.current?.scrollIntoView?.({ block: "start" });
          }}
        >
          {skipLinkLabel}
        </a>
        {banner}
        {header != null && (
          <div ref={headerRef} className="lk-shell__header">
            {header}
          </div>
        )}
        <div className="lk-shell__body">
          {sidebar != null && <div className="lk-shell__sidebar">{sidebar}</div>}
          {/* In fill mode the content area scrolls on its own, so it is a Tab stop (keyboard scrolling). */}
          <Main ref={(el: HTMLElement | null) => void (mainRef.current = el)} id={id} tabIndex={fill ? 0 : -1} className="lk-shell__main">
            {children}
          </Main>
          {aside != null && (
            <aside className="lk-shell__aside" aria-label={asideLabel}>
              {aside}
            </aside>
          )}
        </div>
      </div>
    </ShellContext.Provider>
  );
}
