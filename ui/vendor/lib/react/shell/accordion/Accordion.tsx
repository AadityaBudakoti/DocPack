import { createContext, createElement, useContext, useId, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, type Size } from "../internal";
import "./accordion.css";

/**
 * Height animation without measuring: a one-row grid animates from 0fr to 1fr, so content
 * of any height opens smoothly, nothing jumps, and the server render is already right.
 * Closed content gets `visibility: hidden` after the transition, which also takes it out of
 * the Tab order and the accessibility tree.
 */
function CollapsePanel({ open, still, id, labelledBy, region, children }: { open: boolean; still: boolean; id: string; labelledBy?: string; region?: boolean; children: ReactNode }) {
  return (
    <div
      id={id}
      className="lk-collapse"
      data-open={open}
      data-still={still || undefined}
      role={region ? "region" : undefined}
      aria-labelledby={region ? labelledBy : undefined}
    >
      <div className="lk-collapse__inner">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface AccCtx {
  open: string[];
  toggle: (v: string) => void;
  headingLevel: 2 | 3 | 4 | 5 | 6;
  variant: "plain" | "inset" | "faq";
  still: boolean;
  base: string;
  canClose: (v: string) => boolean;
}
const AccordionContext = createContext<AccCtx | null>(null);

export interface AccordionProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  /** "single": opening one closes the other (default). "multiple": any number open. */
  type?: "single" | "multiple";
  /** Open item values (controlled). Always an array, also for `type="single"`. */
  value?: string[];
  /** Initially open items when uncontrolled. */
  defaultValue?: string[];
  /** Called with the new list of open items. */
  onValueChange?: (value: string[]) => void;
  /** For `type="single"`: allow closing the open item so none is open (default true). */
  collapsible?: boolean;
  /** Heading level wrapping each trigger (default 3), to fit the page outline. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** plain: hairline rows (default). inset: grouped rounded box (iOS Settings). faq: larger questions with a plus/minus. */
  variant?: "plain" | "inset" | "faq";
  /** sm, md (default), lg: row height and text size. */
  size?: Size;
  /** `AccordionItem`s. */
  children: ReactNode;
  className?: string;
}

/**
 * Stacked sections that open and close. WAI-ARIA accordion: each trigger is a button with
 * aria-expanded inside a heading; ↑ ↓ Home End move between triggers.
 */
export function Accordion({ type = "single", value, defaultValue = [], onValueChange, collapsible = true, headingLevel = 3, variant = "plain", size = "md", children, className, onKeyDown, ...rest }: AccordionProps) {
  const [open, setOpen] = useControllableState(value, defaultValue, onValueChange, "Accordion");
  const reduced = useReducedMotion();
  const base = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const canClose = (v: string) => type === "multiple" || collapsible || !open.includes(v);
  const toggle = (v: string) => {
    if (open.includes(v)) {
      if (canClose(v)) setOpen(open.filter((x) => x !== v));
    } else setOpen(type === "single" ? [v] : [...open, v]);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    const t = e.target as HTMLElement;
    if (!t.classList.contains("lk-acc__trigger")) return;
    const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(":scope > .lk-acc__item > .lk-acc__heading > .lk-acc__trigger:not(:disabled)"));
    const i = all.indexOf(t as HTMLButtonElement);
    let n = -1;
    if (e.key === "ArrowDown") n = (i + 1) % all.length;
    else if (e.key === "ArrowUp") n = (i - 1 + all.length) % all.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = all.length - 1;
    if (n < 0) return;
    e.preventDefault();
    all[n]?.focus();
  };
  return (
    <AccordionContext.Provider value={{ open, toggle, headingLevel, variant, still: reduced, base, canClose }}>
      <div className={cx("lk-acc", className)} data-variant={variant} data-size={size} data-still={reduced || undefined} onKeyDown={onKey} {...rest}>
        {children}
      </div>
    </AccordionContext.Provider>
  );
}

export interface AccordionItemProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Unique value within the accordion. */
  value: string;
  /** The trigger text (the question, the section name). */
  title: ReactNode;
  /** Second line under the title, inside the trigger (read as part of its name). */
  description?: ReactNode;
  /** Icon before the title. */
  icon?: ReactNode;
  /** Can't be opened or closed. */
  disabled?: boolean;
  /** The panel content. */
  children: ReactNode;
  className?: string;
}

export function AccordionItem({ value, title, description, icon, disabled, children, className, ...rest }: AccordionItemProps) {
  const ctx = useContext(AccordionContext);
  if (!ctx) throw new Error("<AccordionItem> must be inside <Accordion>.");
  const isOpen = ctx.open.includes(value);
  const safe = value.replace(/[^a-zA-Z0-9_-]/g, "_");
  const trigId = `${ctx.base}-t-${safe}`;
  const panelId = `${ctx.base}-p-${safe}`;
  // An open item in a non-collapsible single accordion can't close: tell assistive tech.
  const locked = isOpen && !ctx.canClose(value);
  return (
    <div className={cx("lk-acc__item", className)} data-open={isOpen || undefined} data-disabled={disabled || undefined} {...rest}>
      {createElement(
        `h${ctx.headingLevel}`,
        { className: "lk-acc__heading" },
        <button
          type="button"
          id={trigId}
          className="lk-acc__trigger"
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-disabled={locked || undefined}
          disabled={disabled}
          onClick={() => ctx.toggle(value)}
        >
          {icon != null && (
            <span className="lk-acc__icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <span className="lk-acc__text">
            <span className="lk-acc__title">{title}</span>
            {description != null && <span className="lk-acc__desc">{description}</span>}
          </span>
          <span className="lk-acc__chev" aria-hidden="true">
            {ctx.variant === "faq" ? (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4.5 10h11" />
                <path className="lk-acc__plus-v" d="M10 4.5v11" />
              </svg>
            ) : (
              Icon.chevronDown()
            )}
          </span>
        </button>,
      )}
      <CollapsePanel open={isOpen} still={ctx.still} id={panelId} labelledBy={trigId} region>
        <div className="lk-acc__content">{children}</div>
      </CollapsePanel>
    </div>
  );
}

// ---------------------------------------------------------------------------

export interface CollapsibleProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Text (or content) of the toggle button. */
  trigger: ReactNode;
  /** Open state (controlled). */
  open?: boolean;
  /** Initial open state when uncontrolled (default false). */
  defaultOpen?: boolean;
  /** Called when the button toggles. */
  onOpenChange?: (open: boolean) => void;
  /** Disable the toggle. */
  disabled?: boolean;
  /** sm, md (default), lg. */
  size?: Size;
  /** Hidden content. */
  children: ReactNode;
  className?: string;
}

/** One show/hide section ("Show advanced options"): a disclosure button and an animated panel. */
export function Collapsible({ trigger, open, defaultOpen = false, onOpenChange, disabled, size = "md", children, className, ...rest }: CollapsibleProps) {
  const [isOpen, setOpen] = useControllableState(open, defaultOpen, onOpenChange, "Collapsible");
  const reduced = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div className={cx("lk-collapsible", className)} data-open={isOpen || undefined} data-size={size} data-still={reduced || undefined} {...rest}>
      <button type="button" className="lk-collapsible__trigger" aria-expanded={isOpen} aria-controls={`${id}-p`} disabled={disabled} onClick={() => setOpen(!isOpen)}>
        <span className="lk-acc__chev" aria-hidden="true">
          {Icon.chevronRight()}
        </span>
        <span>{trigger}</span>
      </button>
      <CollapsePanel open={isOpen} still={reduced} id={`${id}-p`}>
        <div className="lk-collapsible__content">{children}</div>
      </CollapsePanel>
    </div>
  );
}
