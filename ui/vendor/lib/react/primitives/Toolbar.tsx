import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Toolbar as TB } from "radix-ui";
import { cx } from "../utils";
import { Tooltip } from "./Tooltip";
import "./toolbar.css";

export interface ToolbarProps {
  /** Required: names the toolbar, e.g. "Formatting". */
  "aria-label": string;
  /** Toolbar buttons, groups and separators. */
  children: ReactNode;
  /** "labels": icon with caption underneath (Pages). "compact": icons only. */
  variant?: "labels" | "compact";
  /** Extra class on the root element. */
  className?: string;
}

/**
 * Pages-style toolbar. Tab enters once; arrow keys move between items (WAI-ARIA toolbar).
 */
export function Toolbar({ children, variant = "labels", className, ...rest }: ToolbarProps) {
  return (
    <TB.Root className={cx("lk-toolbar", className)} data-variant={variant} aria-label={rest["aria-label"]} loop>
      {children}
    </TB.Root>
  );
}

export interface ToolbarGroupProps {
  /** Buttons in the group. */
  children: ReactNode;
  /** Accessible name of the group. */
  label?: string;
  /** Extra class on the root element. */
  className?: string;
}

export function ToolbarGroup({ children, label, className }: ToolbarGroupProps) {
  return (
    <div className={cx("lk-toolbar__group", className)} role="group" aria-label={label}>
      {children}
    </div>
  );
}

export const ToolbarSeparator = () => <TB.Separator className="lk-toolbar__sep" />;
export const ToolbarSpacer = () => <div className="lk-toolbar__spacer" aria-hidden="true" />;

export interface ToolbarButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  /** Icon; the label shows under it or in a tooltip, depending on the toolbar variant. */
  icon: ReactNode;
  /** Visible caption (labels variant) and accessible name (always). */
  label: string;
  /** Keyboard shortcut shown in the tooltip. */
  shortcut?: string;
  /** Toggle buttons: pressed state (aria-pressed). */
  pressed?: boolean;
  /** Adds a small chevron: the button opens a menu or popover. */
  hasMenu?: boolean;
}

export const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(function ToolbarButton(
  { icon, label, shortcut, pressed, hasMenu, className, ...rest },
  ref,
) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <TB.Button
        ref={ref}
        className={cx("lk-toolbar__btn", className)}
        aria-label={label}
        aria-pressed={pressed}
        data-pressed={pressed || undefined}
        {...rest}
      >
        <span className="lk-toolbar__icon" aria-hidden="true">
          {icon}
          {hasMenu && (
            <svg className="lk-toolbar__chev" viewBox="0 0 8 8" fill="currentColor"><path d="M1 2.5h6L4 6z" /></svg>
          )}
        </span>
        <span className="lk-toolbar__caption" aria-hidden="true">{label}</span>
      </TB.Button>
    </Tooltip>
  );
});

export interface ToolbarToggleGroupProps {
  /** Accessible name of the group ("Text style"). */
  "aria-label": string;
  /** Multiple (bold + italic) or single (alignment). */
  type: "multiple" | "single";
  /** Pressed item value(s): an array for "multiple", a string for "single" (controlled). */
  value: string[] | string;
  /** Called with the new pressed value(s). */
  onValueChange: (v: string[] | string) => void;
  /** The toggles: value, label (tooltip and accessible name), icon, optional shortcut. */
  items: Array<{ value: string; label: string; icon: ReactNode; shortcut?: string; disabled?: boolean }>;
  /** Extra class on the group. */
  className?: string;
}

/** Joined segment of icon toggles (B I U S, alignment) living inside a Toolbar. */
export function ToolbarToggleGroup({ type, value, onValueChange, items, className, ...rest }: ToolbarToggleGroupProps) {
  const common = { className: cx("lk-toolbar__toggles", className), "aria-label": rest["aria-label"] };
  const children = items.map((it) => (
    <Tooltip key={it.value} label={it.label} shortcut={it.shortcut}>
      <TB.ToggleItem value={it.value} aria-label={it.label} className="lk-toolbar__toggle" disabled={it.disabled}>
        {it.icon}
      </TB.ToggleItem>
    </Tooltip>
  ));
  return type === "multiple" ? (
    <TB.ToggleGroup type="multiple" value={value as string[]} onValueChange={(v) => onValueChange(v)} {...common}>
      {children}
    </TB.ToggleGroup>
  ) : (
    <TB.ToggleGroup
      type="single"
      value={value as string}
      // Single groups (alignment) always have one choice: ignore clicks that would clear it.
      onValueChange={(v) => v && onValueChange(v)}
      {...common}
    >
      {children}
    </TB.ToggleGroup>
  );
}
