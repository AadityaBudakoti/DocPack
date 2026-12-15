import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { LayoutGroup, motion } from "motion/react";
import { springs } from "@aadi-ui/core";
import { useMedia, useReducedMotion } from "../../provider";
import { useControllableState, useIsoLayoutEffect } from "../../hooks";
import { cx } from "../../utils";
import { Tooltip } from "../../primitives/Tooltip";
import { Popover } from "../../primitives/Popover";
import { Icon, dirOf, numberFormat, type Size } from "../internal";
import { useShell } from "../app-shell/context";
import { SideSheet } from "../side-sheet/SideSheet";
import "../accordion/accordion.css";
import "./sidebar.css";

export interface SidebarItem {
  /** Unique id; the `value` of the active item. */
  id: string;
  /** Visible label. Long labels are truncated with an ellipsis (full text in the rail tooltip). */
  label: string;
  /** Icon (20px). Needed for the collapsed rail; items without one show their first letter there. */
  icon?: ReactNode;
  /** Link target. Without it the item is a button (client-side navigation via `onValueChange`). */
  href?: string;
  /** Count or short text at the end ("12", "New"). Numbers are formatted and capped at 999+. */
  badge?: number | string;
  /** What the badge means, for screen readers ("unread messages"). */
  badgeLabel?: string;
  /** Nested items: the item becomes a collapsible group. */
  children?: SidebarItem[];
  /** Group starts open (uncontrolled groups). */
  defaultOpen?: boolean;
  /** Not selectable. */
  disabled?: boolean;
}

export interface SidebarSection {
  /** Unique id. */
  id: string;
  /** Small heading above the section ("Workspace"). Hidden in the rail. */
  title?: string;
  items: SidebarItem[];
}

export interface SidebarNavProps {
  /** Sections of items, top to bottom. */
  sections: SidebarSection[];
  /** Id of the active item (controlled). */
  value?: string;
  /** Initial active item when uncontrolled. */
  defaultValue?: string;
  /** Called with the id of the item pressed. */
  onValueChange?: (id: string) => void;
  /** Called on every item press with the event (for routers: call `preventDefault()` on link clicks). */
  onItemClick?: (item: SidebarItem, event: MouseEvent<HTMLElement>) => void;
  /** Collapsed to an icon rail (controlled). */
  collapsed?: boolean;
  /** Initial rail state when uncontrolled. */
  defaultCollapsed?: boolean;
  /** Called when the collapse button is pressed. */
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Show the collapse/expand button (default true). */
  collapsible?: boolean;
  /** Mobile drawer state (controlled). Inside `AppShell` the shell owns it. */
  open?: boolean;
  /** Initial drawer state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the drawer opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /**
   * sidebar: always inline. drawer: always a drawer (with a menu button). auto (default): drawer when the
   * `AppShell` is compact, or (outside a shell) when the window is narrower than 768px.
   */
  mode?: "auto" | "sidebar" | "drawer";
  /** Top slot (workspace switcher, logo, search). A function receives `{ collapsed }` to adapt to the rail. */
  header?: ReactNode | ((state: { collapsed: boolean }) => ReactNode);
  /** Bottom slot that stays put while the list scrolls (account, settings). A function receives `{ collapsed }`. */
  footer?: ReactNode | ((state: { collapsed: boolean }) => ReactNode);
  /** Accessible name of the navigation landmark (default "Main"). */
  label?: string;
  /** sm 28px rows, md 32px (default, macOS), lg 40px. Rows are 44px on touch screens. */
  size?: Size;
  /** Locale for badge numbers. */
  locale?: string;
  className?: string;
}

type Ctx = {
  active: string | undefined;
  select: (item: SidebarItem, e: MouseEvent<HTMLElement>) => void;
  rail: boolean;
  indicator: string;
  reduced: boolean;
  tipSide: "left" | "right";
  nf: Intl.NumberFormat;
};

const contains = (item: SidebarItem, id: string | undefined): boolean => !!id && (item.id === id || !!item.children?.some((c) => contains(c, id)));

function Badge({ item, nf }: { item: SidebarItem; nf: Intl.NumberFormat }) {
  if (item.badge === undefined || item.badge === "" || item.badge === 0) return null;
  const text = typeof item.badge === "number" ? (item.badge > 999 ? `${nf.format(999)}+` : nf.format(item.badge)) : item.badge;
  const spoken = typeof item.badge === "number" ? `${nf.format(item.badge)}${item.badgeLabel ? ` ${item.badgeLabel}` : ""}` : `${item.badge}${item.badgeLabel ? ` ${item.badgeLabel}` : ""}`;
  return (
    <>
      <span className="lk-sidenav__badge" aria-hidden="true">
        {text}
      </span>
      <span className="lk-sr-only">, {spoken}</span>
    </>
  );
}

function Glyph({ item }: { item: SidebarItem }) {
  return (
    <span className="lk-sidenav__icon" aria-hidden="true">
      {item.icon ?? <span className="lk-sidenav__letter">{item.label.trim().charAt(0).toUpperCase()}</span>}
    </span>
  );
}

function Indicator({ ctx }: { ctx: Ctx }) {
  return (
    <motion.span
      layoutId={ctx.indicator}
      className="lk-sidenav__indicator"
      aria-hidden="true"
      transition={ctx.reduced ? { duration: 0 } : { type: "spring", ...springs.glide }}
    />
  );
}

function Leaf({ item, ctx, level }: { item: SidebarItem; ctx: Ctx; level: number }) {
  const isActive = ctx.active === item.id;
  const inner = (
    <>
      {isActive && <Indicator ctx={ctx} />}
      {level === 0 || ctx.rail ? <Glyph item={item} /> : <span className="lk-sidenav__spacer" aria-hidden="true" />}
      <span className="lk-sidenav__label">{item.label}</span>
      <Badge item={item} nf={ctx.nf} />
    </>
  );
  const common = {
    className: "lk-sidenav__item",
    "data-active": isActive || undefined,
    "data-level": level,
    "aria-current": isActive ? ("page" as const) : undefined,
    onClick: (e: MouseEvent<HTMLElement>) => ctx.select(item, e),
  };
  const el = item.href && !item.disabled ? (
    <a href={item.href} {...common}>
      {inner}
    </a>
  ) : (
    <button type="button" disabled={item.disabled} {...common}>
      {inner}
    </button>
  );
  return ctx.rail ? (
    <Tooltip label={item.label} side={ctx.tipSide}>
      {el}
    </Tooltip>
  ) : (
    el
  );
}

function Group({ item, ctx, level, base }: { item: SidebarItem; ctx: Ctx; level: number; base: string }) {
  const [open, setOpen] = useState(item.defaultOpen ?? contains(item, ctx.active));
  const [flyout, setFlyout] = useState(false);
  const holdsActive = contains(item, ctx.active);
  const panelId = `${base}-${item.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  if (ctx.rail) {
    // No room for a nested list in the rail: the group opens a flyout with its items.
    return (
      <Popover
        open={flyout}
        onOpenChange={setFlyout}
        side={ctx.tipSide}
        align="start"
        label={item.label}
        className="lk-sidenav__flyout"
        content={
          <div>
            <p className="lk-sidenav__flytitle" aria-hidden="true">
              {item.label}
            </p>
            <ul className="lk-sidenav__list">
              {item.children!.map((c) => (
                <li key={c.id}>
                  <Leaf
                    item={c}
                    level={1}
                    ctx={{
                      ...ctx,
                      rail: false,
                      indicator: `${ctx.indicator}-fly`,
                      select: (i, e) => {
                        ctx.select(i, e);
                        setFlyout(false);
                      },
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        }
      >
        <button type="button" className="lk-sidenav__item" data-level={level} data-holds-active={holdsActive || undefined} aria-haspopup="true" aria-label={item.label} disabled={item.disabled}>
          {holdsActive && <Indicator ctx={ctx} />}
          <Glyph item={item} />
          <span className="lk-sidenav__label" aria-hidden="true">
            {item.label}
          </span>
        </button>
      </Popover>
    );
  }

  return (
    <>
      <button
        type="button"
        className="lk-sidenav__item lk-sidenav__group"
        data-level={level}
        data-holds-active={(holdsActive && !open) || undefined}
        aria-expanded={open}
        aria-controls={panelId}
        disabled={item.disabled}
        onClick={() => setOpen(!open)}
      >
        {holdsActive && !open && <Indicator ctx={ctx} />}
        {level === 0 ? <Glyph item={item} /> : <span className="lk-sidenav__spacer" aria-hidden="true" />}
        <span className="lk-sidenav__label">{item.label}</span>
        {!open && <Badge item={item} nf={ctx.nf} />}
        <span className="lk-sidenav__chev" aria-hidden="true">
          {Icon.chevronRight()}
        </span>
      </button>
      <div id={panelId} className="lk-collapse" data-open={open} data-still={ctx.reduced || undefined}>
        <div className="lk-collapse__inner">
          <ul className="lk-sidenav__list lk-sidenav__sub">
            {item.children!.map((c) => (
              <li key={c.id}>{c.children?.length ? <Group item={c} ctx={ctx} level={level + 1} base={base} /> : <Leaf item={c} ctx={ctx} level={level + 1} />}</li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

/**
 * App sidebar (macOS / iPadOS style): sections, icons, badges, nested collapsible groups and an
 * active-item highlight that glides between items. Collapses to an icon rail with tooltips, keeps
 * a footer in place, and turns into a drawer on small screens.
 */
export function SidebarNav({
  sections,
  value,
  defaultValue,
  onValueChange,
  onItemClick,
  collapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  collapsible = true,
  open,
  defaultOpen = false,
  onOpenChange,
  mode = "auto",
  header,
  footer,
  label = "Main",
  size = "md",
  locale,
  className,
}: SidebarNavProps) {
  const shell = useShell();
  const reduced = useReducedMotion();
  const narrowWindow = useMedia("(max-width: 767px)");
  const [active, setActive] = useControllableState<string | undefined>(value, defaultValue, onValueChange as ((v: string | undefined) => void) | undefined, "SidebarNav");
  const [isRail, setRail] = useControllableState(collapsed, defaultCollapsed, onCollapsedChange, "SidebarNav");
  const [ownOpen, setOwnOpen] = useControllableState(open, defaultOpen, onOpenChange, "SidebarNav");
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const [rtl, setRtl] = useState(false);
  useIsoLayoutEffect(() => setRtl(dirOf(rootRef.current) === "rtl"));

  const drawer = mode === "drawer" || (mode === "auto" && (shell ? shell.compact : narrowWindow));
  const drawerOpen = shell && mode === "auto" ? shell.navOpen : ownOpen;
  const setDrawerOpen = (o: boolean) => (shell && mode === "auto" ? shell.setNavOpen(o) : setOwnOpen(o));
  const rail = !drawer && isRail;
  const slot = (x: SidebarNavProps["header"], collapsed: boolean) => (typeof x === "function" ? x({ collapsed }) : x);

  const ctxFor = (r: boolean): Ctx => ({
    active,
    rail: r,
    indicator: `${uid}-ind`,
    reduced,
    tipSide: rtl ? "left" : "right",
    nf: numberFormat(locale),
    select: (item, e) => {
      onItemClick?.(item, e);
      if (item.disabled) return;
      setActive(item.id);
      if (drawer) setDrawerOpen(false);
    },
  });

  const body = (r: boolean) => {
    const ctx = ctxFor(r);
    return (
      <LayoutGroup id={uid}>
        <nav className="lk-sidenav__nav" aria-label={label}>
          {sections.map((s) => (
            <div key={s.id} className="lk-sidenav__section">
              {s.title && (
                <span id={`${uid}-s-${s.id}`} className="lk-sidenav__heading">
                  {s.title}
                </span>
              )}
              <ul className="lk-sidenav__list" aria-labelledby={s.title ? `${uid}-s-${s.id}` : undefined}>
                {s.items.map((it) => (
                  <li key={it.id}>{it.children?.length ? <Group item={it} ctx={ctx} level={0} base={uid} /> : <Leaf item={it} ctx={ctx} level={0} />}</li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </LayoutGroup>
    );
  };

  if (drawer) {
    return (
      <div ref={rootRef} className={cx("lk-sidenav-drawer", className)}>
        {!shell && (
          <button type="button" className="lk-sidenav__menubtn" aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
            {Icon.menu()}
            <span>{label === "Main" ? "Menu" : label}</span>
          </button>
        )}
        <SideSheet open={drawerOpen} onOpenChange={setDrawerOpen} title={label === "Main" ? "Navigation" : label} hideTitle side="start" size="sm" className="lk-sidenav-sheet">
          <div className="lk-sidenav" data-size={size} data-in-drawer="" id={shell?.navId}>
            {header != null && <div className="lk-sidenav__header">{slot(header, false)}</div>}
            <div className="lk-sidenav__scroll">{body(false)}</div>
            {footer != null && <div className="lk-sidenav__footer">{slot(footer, false)}</div>}
          </div>
        </SideSheet>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={cx("lk-sidenav", className)} data-size={size} data-rail={rail || undefined} data-still={reduced || undefined}>
      {(header != null || collapsible) && (
        <div className="lk-sidenav__header">
          {header != null && <div className="lk-sidenav__headslot">{slot(header, rail)}</div>}
          {collapsible && (
            <Tooltip label={rail ? "Expand sidebar" : "Collapse sidebar"} side={rtl ? "left" : "right"}>
              <button type="button" className="lk-sidenav__collapse" aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setRail(!rail)}>
                {Icon.sidebar()}
              </button>
            </Tooltip>
          )}
        </div>
      )}
      <div className="lk-sidenav__scroll">{body(rail)}</div>
      {footer != null && <div className="lk-sidenav__footer">{slot(footer, rail)}</div>}
    </div>
  );
}
