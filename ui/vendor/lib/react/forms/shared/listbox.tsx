import { useEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Popover as P } from "radix-ui";
import { createPortal } from "react-dom";
import { useMedia, useReducedMotion } from "../../provider";
import { BottomSheet } from "../../sheet/BottomSheet";
import { cx } from "../../utils";
import { Icons } from "./icons";
import { fold, highlight } from "./text";

/** One choice in a Select, Combobox or MultiSelect. */
export interface ListOption<V extends string = string> {
  value: V;
  /** Visible text; also used for type-ahead and filtering. */
  label: string;
  /** Second line in the list. */
  description?: string;
  /** Leading icon in the list (and in the closed Select). */
  icon?: ReactNode;
  /** Short text at the end of the row (a count, a price, a shortcut). */
  aside?: ReactNode;
  disabled?: boolean;
  /** Options with the same group are shown under that heading, in first-seen order. */
  group?: string;
  /** Extra words that match when filtering (e.g. "Bengaluru" → "Bangalore"). */
  keywords?: string[];
}

export function groupOptions<V extends string>(opts: ListOption<V>[]) {
  const groups: { name?: string; items: { opt: ListOption<V>; index: number }[] }[] = [];
  const at = new Map<string, number>();
  opts.forEach((opt, index) => {
    const key = opt.group ?? "";
    let g = at.get(key);
    if (g === undefined) {
      g = groups.length;
      at.set(key, g);
      groups.push({ name: opt.group, items: [] });
    }
    groups[g]!.items.push({ opt, index });
  });
  // Ungrouped options come first, the rest keep their order.
  return groups;
}

/** Display order (groups gathered together), as indexes into the options array. */
export const displayOrder = <V extends string>(opts: ListOption<V>[]) => groupOptions(opts).flatMap((g) => g.items.map((i) => i.index));

/**
 * Moves through enabled options in display order. `from` is an option index or -1.
 * Never wraps (as the APG listbox pattern recommends for selects).
 */
export function step(order: number[], enabled: (i: number) => boolean, from: number, how: number | "first" | "last"): number {
  if (!order.length) return -1;
  if (how === "first") return order.find(enabled) ?? -1;
  if (how === "last") return [...order].reverse().find(enabled) ?? -1;
  let pos = order.indexOf(from);
  if (pos < 0) return how > 0 ? step(order, enabled, -1, "first") : step(order, enabled, -1, "last");
  const dir = Math.sign(how);
  let left = Math.abs(how);
  let best = from;
  while (left > 0) {
    pos += dir;
    if (pos < 0 || pos >= order.length) break;
    const i = order[pos]!;
    if (enabled(i)) {
      best = i;
      left--;
    }
  }
  return best;
}

/**
 * Type-ahead like a native select: typing "ma" jumps to "Maharashtra"; typing the
 * same letter again cycles through the options starting with it.
 */
export function useTypeahead() {
  const buf = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    /** True while a search string is being typed (Space then types a space instead of selecting). */
    get active() {
      return buf.current !== "";
    },
    find<V extends string>(ch: string, opts: ListOption<V>[], order: number[], from: number): number {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => (buf.current = ""), 650);
      buf.current += fold(ch);
      const q = buf.current;
      const same = q.length > 1 && q.split("").every((c) => c === q[0]);
      const needle = same ? q[0]! : q;
      const pos = Math.max(0, order.indexOf(from));
      // Cycling (or a new single letter) searches after the current option; longer strings include it.
      const startAt = needle.length === 1 ? pos + 1 : pos;
      const rotated = [...order.slice(startAt), ...order.slice(0, startAt)];
      return rotated.find((i) => !opts[i]!.disabled && fold(opts[i]!.label).startsWith(needle)) ?? -1;
    },
  };
}

export interface OptionListProps<V extends string> {
  id: string;
  options: ListOption<V>[];
  /** Index of the highlighted option (aria-activedescendant target). */
  active: number;
  isSelected: (v: V) => boolean;
  onActive: (i: number) => void;
  onPick: (i: number) => void;
  /** Filter text to highlight in labels. */
  query?: string;
  multiple?: boolean;
  label?: string;
  labelledBy?: string;
  /** Scroll the active option into view when this changes (keyboard moves only). */
  scrollKey?: number;
  /** Rendered after the options (a “Create …” row). */
  footer?: ReactNode;
  /** Shown instead of options when there are none. */
  empty?: ReactNode;
  /** Focusable listbox (sheet mode): gets tabIndex and its own aria-activedescendant. */
  focusable?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  listRef?: RefObject<HTMLDivElement | null>;
  /** Option ids are `${id}-o${index}`. */
  className?: string;
  /** Explains why options are unavailable (e.g. a limit). Read with disabled options. */
  disabledReasonId?: string;
}

export const optionId = (listId: string, i: number) => `${listId}-o${i}`;

/** The rows of a listbox. Pointer down never steals focus from the field. */
export function OptionList<V extends string>({ id, options, active, isSelected, onActive, onPick, query, multiple, label, labelledBy, scrollKey, footer, empty, focusable, onKeyDown, listRef, className, disabledReasonId }: OptionListProps<V>) {
  const own = useRef<HTMLDivElement | null>(null);
  const ref = listRef ?? own;
  // Where the pointer last really was. Scrolling the list under a still pointer makes some
  // engines (WebKit) fire pointermove; that must not steal the keyboard highlight.
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const onRowPointerMove = (e: PointerEvent<HTMLDivElement>, index: number, disabled: boolean | undefined) => {
    const last = lastPointer.current;
    lastPointer.current = { x: e.screenX, y: e.screenY };
    // The first event only records a position: it may come from the list appearing under the pointer.
    if (!last || (last.x === e.screenX && last.y === e.screenY)) return;
    if (!disabled && index !== active) onActive(index);
  };
  useEffect(() => {
    if (active < 0) return;
    const el = (ref.current?.ownerDocument ?? document).getElementById(optionId(id, active));
    el?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollKey]);
  const groups = groupOptions(options);
  const row = ({ opt, index }: { opt: ListOption<V>; index: number }) => {
    const sel = isSelected(opt.value);
    return (
      <div
        key={opt.value}
        id={optionId(id, index)}
        role="option"
        aria-selected={sel}
        aria-disabled={opt.disabled || undefined}
        aria-describedby={opt.disabled && disabledReasonId ? disabledReasonId : undefined}
        className="lk-option"
        data-active={index === active || undefined}
        onPointerDown={(e) => e.preventDefault()}
        onPointerMove={(e) => onRowPointerMove(e, index, opt.disabled)}
        onClick={() => !opt.disabled && onPick(index)}
      >
        <span className="lk-option__check" aria-hidden="true">{sel ? (multiple ? Icons.check : Icons.check) : null}</span>
        {opt.icon && <span className="lk-option__icon" aria-hidden="true">{opt.icon}</span>}
        <span className="lk-option__text">
          <span className="lk-option__label">{query ? highlight(opt.label, query) : opt.label}</span>
          {opt.description && <span className="lk-option__desc">{opt.description}</span>}
        </span>
        {opt.aside != null && <span className="lk-option__aside">{opt.aside}</span>}
      </div>
    );
  };
  return (
    <div
      ref={ref}
      id={id}
      // An empty list (no results) is a plain message, not an empty listbox.
      {...(options.length || footer
        ? {
            role: "listbox",
            "aria-label": labelledBy ? undefined : label,
            "aria-labelledby": labelledBy,
            "aria-multiselectable": multiple || undefined,
            "aria-activedescendant": focusable && active >= 0 ? optionId(id, active) : undefined,
          }
        : {})}
      tabIndex={focusable ? 0 : -1}
      className={cx("lk-listbox", className)}
      onKeyDown={onKeyDown}
      // Scrollbar drags and gaps never steal focus from the field.
      onPointerDown={focusable ? undefined : (e) => e.preventDefault()}
    >
      {options.length === 0 && empty}
      {groups.map((g, gi) =>
        g.name ? (
          <div key={g.name} role="group" aria-labelledby={`${id}-g${gi}`} className="lk-listgroup">
            <div id={`${id}-g${gi}`} className="lk-listgroup__label" role="presentation">
              {g.name}
            </div>
            {g.items.map(row)}
          </div>
        ) : (
          <div key="_" role="presentation" className="lk-listgroup">
            {g.items.map(row)}
          </div>
        ),
      )}
      {footer}
    </div>
  );
}

/** True on phones: lists open as a bottom sheet there instead of a small popover. */
export function useSheetMode(mode: "auto" | "never" | "always" = "auto") {
  const small = useMedia("(pointer: coarse) and (max-width: 640px)");
  return mode === "always" || (mode === "auto" && small);
}

/**
 * The floating surface for lists. Anchored to the field box; never takes focus
 * (focus stays in the field, options are reached with aria-activedescendant).
 */
export function ListPopover({
  open,
  onOpenChange,
  anchor,
  anchorRef,
  children,
  className,
  takeFocus,
  align = "start",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  anchor: ReactNode;
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  className?: string;
  /** Let the popover's content take focus (a search box inside it). */
  takeFocus?: boolean;
  align?: "start" | "center" | "end";
}) {
  const reduced = useReducedMotion();
  return (
    <P.Root open={open} onOpenChange={onOpenChange}>
      <P.Anchor asChild>{anchor}</P.Anchor>
      <P.Portal>
        <P.Content
          role={undefined}
          className={cx("lk-listpop lk-glass", className)}
          data-still={reduced || undefined}
          side="bottom"
          align={align}
          sideOffset={6}
          collisionPadding={10}
          avoidCollisions
          onOpenAutoFocus={(e) => !takeFocus && e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            // The field toggles the list itself; don't close-then-reopen.
            if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
        >
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

/** Bottom sheet portalled to <body> (so a transformed ancestor can't trap it). */
export function ListSheet({ open, onOpenChange, title, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} detents={[0.6, 0.92]} className="lk-listsheet">
      {children}
    </BottomSheet>,
    document.body,
  );
}
