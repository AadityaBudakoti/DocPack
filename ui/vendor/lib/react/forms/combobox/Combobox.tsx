import { forwardRef, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent, type ReactNode } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { useFieldControl } from "../field/Field";
import { Icons, Spinner } from "../shared/icons";
import { ListPopover, OptionList, optionId, step, type ListOption } from "../shared/listbox";
import { fold, matches } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./combobox.css";

export interface ComboboxProps<V extends string = string> {
  /** All options, or (with `filter={false}`) the current results from your server. */
  options: ListOption<V>[];
  /** Chosen value (controlled). */
  value?: V | null;
  defaultValue?: V | null;
  /** Called when an option is chosen, or with null when the text is cleared. */
  onValueChange?: (value: V | null) => void;
  /** Text in the box (controlled). */
  inputValue?: string;
  defaultInputValue?: string;
  /** Called on every keystroke. Use it to fetch results for async search. */
  onInputChange?: (text: string) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Filter `options` by the typed text (accent- and case-insensitive, every word must match). Pass false when the server filters, or a function of your own. */
  filter?: boolean | ((option: ListOption<V>, query: string) => boolean);
  /** Shows a spinner and announces “Loading” (async search). */
  loading?: boolean;
  /** Shown when nothing matches. Default "No results". */
  emptyMessage?: ReactNode;
  /** Adds a “Create ‘…’” row when the text matches no option exactly. Return the new option's value to select it. */
  onCreate?: (text: string) => V | void;
  /** Text of the create row. Default: Create “text”. */
  createLabel?: (text: string) => string;
  /** Keep text that matches no option when leaving the field (free text). Default false: it reverts to the chosen option. */
  allowCustomValue?: boolean;
  /** Open the list when the field gets focus. Default false (opens on typing or ↓). */
  openOnFocus?: boolean;
  placeholder?: string;
  /** Submitted with the form: the chosen value (or the text, with allowCustomValue). */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** Icon at the start. Default: none. */
  leadingIcon?: ReactNode;
  className?: string;
  /** Extra attributes for the <input> (autoComplete, inputMode, data-*). */
  inputProps?: Omit<ComponentPropsWithoutRef<"input">, "value" | "defaultValue" | "onChange" | "role" | "size">;
}

const isComposing = (e: KeyboardEvent) => e.nativeEvent.isComposing || e.keyCode === 229;

/**
 * Searchable single choice (WAI-ARIA combobox with list autocomplete). Filters as you
 * type, highlights the match, supports async results, “no results” and “Create …”.
 * Enter while an IME is composing confirms the text, never an option.
 */
function ComboboxInner<V extends string>(
  {
    options,
    value: valueProp,
    defaultValue = null,
    onValueChange,
    inputValue: inputProp,
    defaultInputValue,
    onInputChange,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    filter = true,
    loading,
    emptyMessage = "No results",
    onCreate,
    createLabel = (t) => `Create “${t}”`,
    allowCustomValue,
    openOnFocus,
    placeholder,
    name,
    required,
    disabled,
    invalid,
    size = "md",
    id,
    leadingIcon,
    className,
    inputProps,
    ...aria
  }: ComboboxProps<V>,
  ref: React.ForwardedRef<HTMLInputElement>,
) {
  const [value, setValue] = useControllableState<V | null>(valueProp, defaultValue, onValueChange, "Combobox");
  const labelOf = (v: V | null) => (v == null ? "" : (options.find((o) => o.value === v)?.label ?? ""));
  const [text, setTextState] = useControllableState(inputProp, defaultInputValue ?? labelOf(defaultValue), onInputChange, "Combobox");
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange, "Combobox");
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, required, disabled });
  const listId = useId();
  const statusId = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState(-1);
  const [scrollKey, setScrollKey] = useState(0);
  const composing = useRef(false);
  // Remember labels of chosen options, so async results that no longer include it still show it.
  const chosenLabel = useRef(labelOf(value));
  if (value != null) {
    const l = labelOf(value);
    if (l) chosenLabel.current = l;
  }
  useFormReset(input, () => {
    setValue(defaultValue);
    setTextState(labelOf(defaultValue));
    setDirty(false);
  });
  // A value set from outside updates the text (unless the person is typing).
  useEffect(() => {
    if (!dirty && value != null) setTextState(chosenLabel.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const query = dirty ? text : "";
  const shown = useMemo(() => {
    if (!filter || !query.trim()) return options;
    const f = typeof filter === "function" ? filter : (o: ListOption<V>, q: string) => matches([o.label, ...(o.keywords ?? [])].join(" "), q);
    return options.filter((o) => f(o, query));
  }, [options, filter, query]);
  const exact = shown.some((o) => fold(o.label) === fold(text.trim()));
  const canCreate = !!onCreate && dirty && text.trim() !== "" && !exact && !loading;
  const rows = shown.length + (canCreate ? 1 : 0);
  const order = useMemo(() => Array.from({ length: rows }, (_, i) => i), [rows]);
  const enabled = (i: number) => i === shown.length ? canCreate : !shown[i]?.disabled;

  // Highlight the first result as you type, so Enter takes it.
  useEffect(() => {
    if (!open) return;
    if (dirty) setActive(query.trim() ? step(order, enabled, -1, "first") : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, rows, open]);

  const move = (i: number) => {
    setActive(i);
    setScrollKey((k) => k + 1);
  };
  const openList = (start?: "first" | "last" | "selected") => {
    if (!open) {
      const sel = shown.findIndex((o) => o.value === value);
      move(start === "first" ? step(order, enabled, -1, "first") : start === "last" ? step(order, enabled, -1, "last") : sel >= 0 ? sel : -1);
    }
    setOpen(true);
  };

  const choose = (i: number) => {
    if (i === shown.length && canCreate) {
      const created = onCreate!(text.trim());
      if (created != null) {
        chosenLabel.current = text.trim();
        setValue(created);
      }
      setTextState(text.trim());
    } else {
      const o = shown[i];
      if (!o || o.disabled) return;
      chosenLabel.current = o.label;
      setValue(o.value);
      setTextState(o.label);
    }
    setDirty(false);
    setOpen(false);
  };

  const commitOnLeave = () => {
    setOpen(false);
    if (!dirty) return;
    setDirty(false);
    if (text.trim() === "") {
      setValue(null);
      setTextState("");
    } else if (allowCustomValue) {
      // keep the text
    } else {
      const hit = options.find((o) => !o.disabled && fold(o.label) === fold(text.trim()));
      if (hit) {
        chosenLabel.current = hit.label;
        setValue(hit.value);
        setTextState(hit.label);
      } else setTextState(value != null ? chosenLabel.current : "");
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    inputProps?.onKeyDown?.(e);
    if (e.defaultPrevented || ctl.disabled) return;
    if (isComposing(e) || composing.current) return; // the IME owns these keys
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openList(e.altKey ? "selected" : active >= 0 ? "selected" : "first");
        else move(step(order, enabled, active, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openList("last");
        else move(step(order, enabled, active, -1));
        break;
      case "PageDown":
        if (open) {
          e.preventDefault();
          move(step(order, enabled, active, 10));
        }
        break;
      case "PageUp":
        if (open) {
          e.preventDefault();
          move(step(order, enabled, active, -10));
        }
        break;
      case "Enter":
        if (open && active >= 0) {
          e.preventDefault();
          choose(active);
        }
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        } else if (text) {
          e.preventDefault();
          e.stopPropagation();
          setTextState("");
          setValue(null);
          setDirty(false);
        }
        break;
      case "Tab":
        if (open) commitOnLeave();
        break;
    }
  };

  // Polite summary for screen readers, after typing settles.
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!open) {
      setStatus("");
      return;
    }
    const t = setTimeout(
      () => setStatus(loading ? "Loading results" : shown.length === 0 ? (typeof emptyMessage === "string" ? emptyMessage : "No results") + (canCreate ? `. ${createLabel(text.trim())} is available.` : "") : `${shown.length} ${shown.length === 1 ? "result" : "results"} available.`),
      450,
    );
    return () => clearTimeout(t);
  }, [open, loading, shown.length, canCreate, text, emptyMessage, createLabel]);

  const createRow = canCreate ? (
    <div
      id={optionId(listId, shown.length)}
      role="option"
      aria-selected={false}
      className="lk-option lk-option--create"
      data-active={active === shown.length || undefined}
      onPointerDown={(e) => e.preventDefault()}
      onPointerMove={() => active !== shown.length && setActive(shown.length)}
      onClick={() => choose(shown.length)}
    >
      <span className="lk-option__check" aria-hidden="true" />
      <span className="lk-option__icon" aria-hidden="true">{Icons.plus}</span>
      <span className="lk-option__text"><span className="lk-option__label">{createLabel(text.trim())}</span></span>
    </div>
  ) : null;

  const emptyRow =
    loading && shown.length === 0 ? (
      <div className="lk-listmsg" role="presentation"><Spinner /> Searching…</div>
    ) : shown.length === 0 && !canCreate ? (
      <div className="lk-listmsg" role="presentation">{emptyMessage}</div>
    ) : null;

  const field = (
    <div
      ref={box}
      className={cx("lk-control lk-combo", className)}
      data-size={size}
      data-invalid={isInvalid || undefined}
      data-disabled={ctl.disabled || undefined}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).closest(".lk-control__icon")) {
          e.preventDefault();
          input.current?.focus();
        }
      }}
    >
      {leadingIcon && <span className="lk-control__icon">{leadingIcon}</span>}
      <input
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        {...inputProps}
        ref={(n) => {
          input.current = n;
          if (typeof ref === "function") ref(n);
          else if (ref) ref.current = n;
        }}
        {...ctl}
        aria-describedby={[ctl["aria-describedby"], open ? statusId : undefined].filter(Boolean).join(" ") || undefined}
        aria-label={aria["aria-label"]}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(listId, active) : undefined}
        aria-busy={loading || undefined}
        className="lk-control__input"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setTextState(e.target.value);
          setDirty(true);
          if (!open) setOpen(true);
        }}
        onCompositionStart={() => (composing.current = true)}
        onCompositionEnd={() => (composing.current = false)}
        onFocus={(e) => {
          inputProps?.onFocus?.(e);
          if (openOnFocus && !open) openList("selected");
        }}
        onBlur={(e) => {
          inputProps?.onBlur?.(e);
          commitOnLeave();
        }}
        onKeyDown={onKey}
      />
      <span className="lk-control__end">
        {loading && <Spinner />}
        {text && !ctl.disabled && (
          <button
            type="button"
            className="lk-ctlbtn"
            data-kind="clear"
            aria-label="Clear"
            tabIndex={-1}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              setTextState("");
              setValue(null);
              setDirty(true);
              input.current?.focus();
            }}
          >
            {Icons.clear}
          </button>
        )}
        <button
          type="button"
          className="lk-ctlbtn lk-combo__toggle"
          aria-label="Show suggestions"
          aria-expanded={open}
          tabIndex={-1}
          disabled={ctl.disabled}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            input.current?.focus();
            if (open) setOpen(false);
            else openList("selected");
          }}
        >
          {Icons.chevronDown}
        </button>
      </span>
    </div>
  );

  return (
    <>
      <ListPopover open={open && !ctl.disabled} onOpenChange={(o) => (o ? setOpen(true) : commitOnLeave())} anchor={field} anchorRef={box}>
        <OptionList
          id={listId}
          options={shown}
          active={active}
          scrollKey={scrollKey}
          isSelected={(v) => v === value}
          onActive={setActive}
          onPick={choose}
          query={query}
          label={aria["aria-label"] ?? "Suggestions"}
          footer={createRow}
          empty={emptyRow}
        />
      </ListPopover>
      <span id={statusId} className="lk-sr-only" role="status">
        {status}
      </span>
      {name && <input type="hidden" name={name} value={allowCustomValue && value == null ? text : (value ?? "")} disabled={ctl.disabled} />}
    </>
  );
}

export const Combobox = forwardRef(ComboboxInner) as <V extends string = string>(p: ComboboxProps<V> & { ref?: React.Ref<HTMLInputElement> }) => React.ReactElement;
