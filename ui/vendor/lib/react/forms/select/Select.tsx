import { forwardRef, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { useField, useFieldControl } from "../field/Field";
import { Icons } from "../shared/icons";
import { joinIds } from "../shared/text";
import { ListPopover, ListSheet, OptionList, displayOrder, optionId, step, useSheetMode, useTypeahead, type ListOption } from "../shared/listbox";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./select.css";

export interface SelectProps<V extends string = string> {
  /** The choices. Use `group` on options for headings, `disabled` for unavailable ones. */
  options: ListOption<V>[];
  /** Selected value (controlled). `null` shows the placeholder. */
  value?: V | null;
  /** Starting value (uncontrolled); also what a form reset restores. */
  defaultValue?: V | null;
  /** Called when the person picks an option. */
  onValueChange?: (value: V) => void;
  /** Whether the list is open (controlled). */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Text shown when nothing is chosen. Default "Choose…". */
  placeholder?: string;
  /** Submitted with the form (a hidden input holds the value). */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  /** Red outline and aria-invalid. Automatic inside a Field with an error. */
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  /** Needed when not inside a Field. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  /** On phones the list opens as a bottom sheet. "never" keeps the popover; "always" forces the sheet. */
  sheet?: "auto" | "never" | "always";
  /** Title of the bottom sheet. Defaults to the aria-label or "Choose an option". */
  sheetTitle?: string;
  className?: string;
  /** Extra props for the trigger button (data-*, onBlur…). */
  triggerProps?: Omit<ComponentPropsWithoutRef<"button">, "children" | "value" | "role" | "type">;
}

/**
 * Single-choice list following the WAI-ARIA select-only combobox pattern: focus stays
 * on the field, arrows move, type-ahead jumps, Enter picks. Submits via a hidden input.
 */
function SelectInner<V extends string>(
  { options, value: valueProp, defaultValue = null, onValueChange, open: openProp, defaultOpen = false, onOpenChange, placeholder = "Choose…", name, required, disabled, invalid, size = "md", id, sheet = "auto", sheetTitle, className, triggerProps, ...aria }: SelectProps<V>,
  ref: React.ForwardedRef<HTMLButtonElement>,
) {
  const [value, setValue] = useControllableState<V | null>(valueProp, defaultValue, (v) => v !== null && onValueChange?.(v), "Select");
  const [open, setOpenState] = useControllableState(openProp, defaultOpen, onOpenChange, "Select");
  const field = useField();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, required, disabled });
  const listId = useId();
  const valueId = useId();
  const btn = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const sheetMode = useSheetMode(sheet);
  const order = useMemo(() => displayOrder(options), [options]);
  const enabled = (i: number) => !options[i]?.disabled;
  const selectedIndex = options.findIndex((o) => o.value === value);
  const [active, setActive] = useState(-1);
  const [scrollKey, setScrollKey] = useState(0);
  const ta = useTypeahead();
  useFormReset(btn, () => setValue(defaultValue));

  const move = (i: number) => {
    setActive(i);
    setScrollKey((k) => k + 1);
  };
  const setOpen = (o: boolean, start?: number | "first" | "last") => {
    if (o && !open) {
      const i = start === "first" || start === "last" ? step(order, enabled, -1, start) : typeof start === "number" ? start : selectedIndex >= 0 ? selectedIndex : step(order, enabled, -1, "first");
      move(i);
    }
    setOpenState(o);
  };
  // A controlled open from outside still needs a starting highlight.
  useEffect(() => {
    if (open && active < 0) move(selectedIndex >= 0 ? selectedIndex : step(order, enabled, -1, "first"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // In sheet mode the list itself takes focus once the sheet is up.
  useEffect(() => {
    if (!open || !sheetMode) return;
    const t = setTimeout(() => listRef.current?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [open, sheetMode]);

  const pick = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    setValue(o.value);
    setOpen(false);
    btn.current?.focus({ preventScroll: true });
  };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (ctl.disabled) return;
    const k = e.key;
    if (!open) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") {
        e.preventDefault();
        setOpen(true, k === "ArrowUp" && !e.altKey && selectedIndex < 0 ? "first" : undefined);
      } else if (k === "Home" || k === "End") {
        e.preventDefault();
        setOpen(true, k === "Home" ? "first" : "last");
      } else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const i = ta.find(k, options, order, selectedIndex);
        setOpen(true, i >= 0 ? i : undefined);
      }
      return;
    }
    switch (k) {
      case "ArrowDown":
        e.preventDefault();
        move(step(order, enabled, active, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (e.altKey) pick(active);
        else move(step(order, enabled, active, -1));
        break;
      case "PageDown":
        e.preventDefault();
        move(step(order, enabled, active, 10));
        break;
      case "PageUp":
        e.preventDefault();
        move(step(order, enabled, active, -10));
        break;
      case "Home":
        e.preventDefault();
        move(step(order, enabled, -1, "first"));
        break;
      case "End":
        e.preventDefault();
        move(step(order, enabled, -1, "last"));
        break;
      case "Enter":
        e.preventDefault();
        pick(active);
        break;
      case " ":
        if (ta.active) {
          ta.find(" ", options, order, active);
          e.preventDefault();
          break;
        }
        e.preventDefault();
        pick(active);
        break;
      case "Escape":
        // Close the list without letting a surrounding dialog close too.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        btn.current?.focus({ preventScroll: true });
        break;
      case "Tab":
        // APG: Tab picks the highlighted option and moves on.
        if (active >= 0 && enabled(active) && !sheetMode) {
          const o = options[active]!;
          setValue(o.value);
        }
        setOpen(false);
        break;
      default:
        if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const i = ta.find(k, options, order, active);
          if (i >= 0) move(i);
        }
    }
  };

  const sel = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  // Name = label + current value ("City, Pune"), so the choice is read wherever focus lands.
  const labelledBy = aria["aria-labelledby"] ?? (aria["aria-label"] ? undefined : field?.labelId);
  const triggerLabelledBy = joinIds(labelledBy ?? (aria["aria-label"] ? ctl.id : undefined), valueId);
  const list = (
    <OptionList
      id={listId}
      listRef={listRef}
      options={options}
      active={active}
      scrollKey={scrollKey}
      isSelected={(v) => v === value}
      onActive={setActive}
      onPick={pick}
      label={aria["aria-label"]}
      labelledBy={labelledBy}
      focusable={sheetMode}
      onKeyDown={sheetMode ? onKey : undefined}
    />
  );

  const trigger = (
    <button
      {...triggerProps}
      ref={(n) => {
        btn.current = n;
        if (typeof ref === "function") ref(n);
        else if (ref) ref.current = n;
      }}
      type="button"
      role="combobox"
      id={ctl.id}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-activedescendant={open && !sheetMode && active >= 0 ? optionId(listId, active) : undefined}
      aria-label={aria["aria-label"]}
      aria-labelledby={triggerLabelledBy}
      aria-describedby={ctl["aria-describedby"]}
      aria-invalid={ctl["aria-invalid"]}
      aria-errormessage={ctl["aria-errormessage"]}
      aria-required={ctl.required}
      disabled={ctl.disabled}
      className={cx("lk-control lk-sel", className)}
      data-size={size}
      data-invalid={isInvalid || undefined}
      data-disabled={ctl.disabled || undefined}
      data-focus={open && !sheetMode ? "" : undefined}
      data-placeholder={!sel || undefined}
      onClick={(e) => {
        triggerProps?.onClick?.(e);
        setOpen(!open);
      }}
      onKeyDown={(e) => {
        triggerProps?.onKeyDown?.(e);
        onKey(e);
      }}
    >
      {sel?.icon && <span className="lk-control__icon">{sel.icon}</span>}
      <span id={valueId} className="lk-sel__value">
        {sel ? sel.label : placeholder}
      </span>
      <span className="lk-sel__chev" aria-hidden="true">
        {Icons.chevronsUpDown}
      </span>
    </button>
  );

  return (
    <>
      {sheetMode ? (
        <>
          {trigger}
          {open && (
            <ListSheet open={open} onOpenChange={(o) => setOpen(o)} title={sheetTitle ?? aria["aria-label"] ?? "Choose an option"}>
              {list}
            </ListSheet>
          )}
        </>
      ) : (
        <ListPopover open={open} onOpenChange={(o) => setOpen(o)} anchor={trigger} anchorRef={btn}>
          {list}
        </ListPopover>
      )}
      {name && <input type="hidden" name={name} value={value ?? ""} disabled={ctl.disabled} />}
    </>
  );
}

export const Select = forwardRef(SelectInner) as <V extends string = string>(p: SelectProps<V> & { ref?: React.Ref<HTMLButtonElement> }) => React.ReactElement;

export interface NativeSelectProps extends Omit<ComponentPropsWithoutRef<"select">, "size" | "value" | "defaultValue" | "onChange"> {
  /** Options as data (or pass <option> children). */
  options?: Array<{ value: string; label: string; disabled?: boolean; group?: string }>;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onChange?: ComponentPropsWithoutRef<"select">["onChange"];
  /** Adds a first, empty option with this text. With `required`, choosing nothing fails validation. */
  placeholder?: string;
  size?: FieldSize;
  invalid?: boolean;
  className?: string;
}

/**
 * The browser's own <select>, styled to match. Best for long simple lists on phones
 * (the system wheel/picker) and anywhere JS is optional.
 */
export const NativeSelect = forwardRef<HTMLSelectElement, NativeSelectProps>(function NativeSelect(
  { options, value: valueProp, defaultValue, onValueChange, onChange, placeholder, size = "md", invalid, className, id, required, disabled, children, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": describedBy, invalid, required, disabled });
  const groups = options ? Array.from(new Set(options.map((o) => o.group ?? ""))) : [];
  const opt = (o: { value: string; label: string; disabled?: boolean }) => (
    <option key={o.value} value={o.value} disabled={o.disabled}>
      {o.label}
    </option>
  );
  return (
    <div className={cx("lk-control lk-nselect", className)} data-size={size} data-invalid={isInvalid || undefined} data-disabled={ctl.disabled || undefined}>
      <select
        ref={ref}
        {...rest}
        {...ctl}
        className="lk-control__input lk-nselect__input"
        value={valueProp}
        defaultValue={valueProp === undefined ? (defaultValue ?? (placeholder ? "" : undefined)) : undefined}
        onChange={(e) => {
          onChange?.(e);
          onValueChange?.(e.target.value);
        }}
      >
        {placeholder != null && (
          <option value="" disabled={required}>
            {placeholder}
          </option>
        )}
        {options
          ? groups.map((g) =>
              g ? (
                <optgroup key={g} label={g}>
                  {options.filter((o) => o.group === g).map(opt)}
                </optgroup>
              ) : (
                options.filter((o) => !o.group).map(opt)
              ),
            )
          : children}
      </select>
      <span className="lk-sel__chev" aria-hidden="true">
        {Icons.chevronsUpDown}
      </span>
    </div>
  );
});
