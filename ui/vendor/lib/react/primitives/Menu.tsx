import type { ReactNode } from "react";
import { ContextMenu as CM, DropdownMenu as DM, Menubar as MB } from "radix-ui";
import { cx } from "../utils";
import { Kbd } from "./shortcut";
import "./menu.css";

/**
 * One data format for every menu (dropdown, right-click, menu bar), so an app
 * defines its commands once and shows them anywhere.
 */
export type MenuEntry =
  | {
      type?: "item";
      label: string;
      /** e.g. "Mod+B" — rendered as ⌘B on Mac, Ctrl+B elsewhere. Display only. */
      shortcut?: string;
      icon?: ReactNode;
      disabled?: boolean;
      destructive?: boolean;
      onSelect?: () => void;
    }
  | { type: "checkbox"; label: string; checked: boolean; onCheckedChange: (v: boolean) => void; shortcut?: string; disabled?: boolean }
  | { type: "radio"; value: string; onValueChange: (v: string) => void; options: Array<{ value: string; label: string; disabled?: boolean }> }
  | { type: "submenu"; label: string; icon?: ReactNode; disabled?: boolean; items: MenuEntry[] }
  | { type: "label"; label: string }
  | { type: "separator" };

type Kit = typeof DM | typeof CM | typeof MBKit;

// Menubar's parts are named Menubar*; give them the same shape as the others.
const MBKit = {
  Item: MB.Item,
  CheckboxItem: MB.CheckboxItem,
  ItemIndicator: MB.ItemIndicator,
  RadioGroup: MB.RadioGroup,
  RadioItem: MB.RadioItem,
  Sub: MB.Sub,
  SubTrigger: MB.SubTrigger,
  SubContent: MB.SubContent,
  Portal: MB.Portal,
  Label: MB.Label,
  Separator: MB.Separator,
};

const Check = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
  </svg>
);
const Chevron = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 3.5 10.5 8 6 12.5" />
  </svg>
);

/** Renders entries with whichever Radix menu kit is passed in. */
export function renderEntries(K: Kit, entries: MenuEntry[]): ReactNode {
  return entries.map((e, i) => {
    switch (e.type) {
      case "separator":
        return <K.Separator key={i} className="lk-menu__sep" />;
      case "label":
        return (
          <K.Label key={i} className="lk-menu__label">
            {e.label}
          </K.Label>
        );
      case "checkbox":
        return (
          <K.CheckboxItem key={i} className="lk-menu__item" checked={e.checked} onCheckedChange={(v) => e.onCheckedChange(v === true)} disabled={e.disabled}>
            <span className="lk-menu__check">
              <K.ItemIndicator>
                <Check />
              </K.ItemIndicator>
            </span>
            <span className="lk-menu__text">{e.label}</span>
            {e.shortcut && <span className="lk-menu__shortcut"><Kbd combo={e.shortcut} /></span>}
          </K.CheckboxItem>
        );
      case "radio":
        return (
          <K.RadioGroup key={i} value={e.value} onValueChange={e.onValueChange}>
            {e.options.map((o) => (
              <K.RadioItem key={o.value} value={o.value} className="lk-menu__item" disabled={o.disabled}>
                <span className="lk-menu__check">
                  <K.ItemIndicator>
                    <Check />
                  </K.ItemIndicator>
                </span>
                <span className="lk-menu__text">{o.label}</span>
              </K.RadioItem>
            ))}
          </K.RadioGroup>
        );
      case "submenu":
        return (
          <K.Sub key={i}>
            <K.SubTrigger className="lk-menu__item" disabled={e.disabled}>
              <span className="lk-menu__check">{e.icon}</span>
              <span className="lk-menu__text">{e.label}</span>
              <span className="lk-menu__chevron">
                <Chevron />
              </span>
            </K.SubTrigger>
            <K.Portal>
              <K.SubContent className="lk-menu lk-glass" sideOffset={-4} alignOffset={-5} collisionPadding={8}>
                {renderEntries(K, e.items)}
              </K.SubContent>
            </K.Portal>
          </K.Sub>
        );
      default:
        return (
          <K.Item key={i} className={cx("lk-menu__item", e.destructive && "lk-menu__item--destructive")} disabled={e.disabled} onSelect={() => e.onSelect?.()}>
            <span className="lk-menu__check">{e.icon}</span>
            <span className="lk-menu__text">{e.label}</span>
            {e.shortcut && <span className="lk-menu__shortcut"><Kbd combo={e.shortcut} /></span>}
          </K.Item>
        );
    }
  });
}

// ---------------------------------------------------------------------------

export interface DropdownMenuProps {
  /** The trigger element (usually a Button). It receives the open/close behaviour. */
  children: ReactNode;
  /** Menu entries: items, checkable items, separators, labels and submenus. */
  items: MenuEntry[];
  /** Alignment of the menu against the trigger. Default "start". */
  align?: "start" | "center" | "end";
  /** Side of the trigger the menu opens on (flips when there is no room). Default "bottom". */
  side?: "top" | "bottom" | "left" | "right";
  /** Whether the menu is open (controlled). Leave undefined to let the trigger manage it. */
  open?: boolean;
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean;
  /** Called when the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Extra class on the menu panel. */
  className?: string;
}

/** Menu that opens from a trigger (click, Enter, Space or ↓); full keyboard support and typeahead. */
export function DropdownMenu({ children, items, align = "start", side = "bottom", open, defaultOpen, onOpenChange, className }: DropdownMenuProps) {
  return (
    <DM.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <DM.Trigger asChild>{children}</DM.Trigger>
      <DM.Portal>
        <DM.Content className={cx("lk-menu lk-glass", className)} align={align} side={side} sideOffset={6} collisionPadding={8}>
          {renderEntries(DM, items)}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

export interface ContextMenuProps {
  /** The area that opens the menu on right-click / long-press / Shift+F10. */
  children: ReactNode;
  /** Menu entries: items, checkable items, separators, labels and submenus. */
  items: MenuEntry[];
  /** Called when the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Turn the context menu off (the browser's own menu shows instead). */
  disabled?: boolean;
  /** Extra class on the menu panel. */
  className?: string;
}

/** Right-click / long-press / Shift+F10 menu for an area. */
export function ContextMenu({ children, items, onOpenChange, disabled, className }: ContextMenuProps) {
  return (
    <CM.Root onOpenChange={onOpenChange}>
      <CM.Trigger asChild disabled={disabled}>
        {children}
      </CM.Trigger>
      <CM.Portal>
        <CM.Content className={cx("lk-menu lk-glass", className)} collisionPadding={8}>
          {renderEntries(CM, items)}
        </CM.Content>
      </CM.Portal>
    </CM.Root>
  );
}

export interface MenuBarProps {
  /** Top-level menus with their entries. */
  menus: Array<{ label: string; items: MenuEntry[] }>;
  /** Extra class on the root element. */
  className?: string;
  /** Accessible name, for when there is no visible label. */
  "aria-label"?: string;
}

/** macOS-style menu bar: click to open, then hover moves between menus; full keyboard support. */
export function MenuBar({ menus, className, ...rest }: MenuBarProps) {
  return (
    <MB.Root className={cx("lk-menubar", className)} aria-label={rest["aria-label"] ?? "Menu bar"}>
      {menus.map((m) => (
        <MB.Menu key={m.label}>
          <MB.Trigger className="lk-menubar__trigger">{m.label}</MB.Trigger>
          <MB.Portal>
            <MB.Content className="lk-menu lk-menu--bar lk-glass" align="start" sideOffset={4} collisionPadding={8}>
              {renderEntries(MBKit, m.items)}
            </MB.Content>
          </MB.Portal>
        </MB.Menu>
      ))}
    </MB.Root>
  );
}
