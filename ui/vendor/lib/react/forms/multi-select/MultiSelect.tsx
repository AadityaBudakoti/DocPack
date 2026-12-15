import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { useFieldControl } from "../field/Field";
import { Icons } from "../shared/icons";
import { ListPopover, OptionList, displayOrder, optionId, step, type ListOption } from "../shared/listbox";
import { fold, matches } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./multi-select.css";

const isComposing = (e: KeyboardEvent) => e.nativeEvent.isComposing || e.keyCode === 229;

function Chip({ label, onRemove, disabled, removeLabel }: { label: ReactNode; onRemove: () => void; disabled?: boolean; removeLabel: string }) {
  return (
    <span className="lk-fchip" role="listitem">
      <span className="lk-fchip__label">{label}</span>
      {!disabled && (
        <button type="button" className="lk-fchip__x" aria-label={removeLabel} onClick={onRemove} onPointerDown={(e) => e.preventDefault()}>
          {Icons.x}
        </button>
      )}
    </span>
  );
}

export interface MultiSelectProps<V extends string = string> {
  options: ListOption<V>[];
  /** Chosen values in the order they were picked (controlled). */
  value?: V[];
  defaultValue?: V[];
  onValueChange?: (value: V[]) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Most that can be chosen. The rest stay visible but unavailable, with the reason read out. */
  max?: number;
  /** Text explaining the limit. Default: “You can choose up to {max}. Remove one to choose another.” */
  maxMessage?: (max: number) => string;
  placeholder?: string;
  /** Each value is submitted as its own `name=value` pair (like a multiple <select>). */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  className?: string;
}

/**
 * Pick several from a list: chips with remove buttons, search inside, Backspace removes
 * the last chip, optional limit with an explanation. Submits one value per pick.
 */
export function MultiSelect<V extends string = string>({
  options,
  value: valueProp,
  defaultValue = [],
  onValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  max,
  maxMessage = (m) => `You can choose up to ${m}. Remove one to choose another.`,
  placeholder = "Choose…",
  name,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  className,
  ...aria
}: MultiSelectProps<V>) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "MultiSelect");
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange, "MultiSelect");
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, required, disabled });
  const listId = useId();
  const reasonId = useId();
  const statusId = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(-1);
  const [scrollKey, setScrollKey] = useState(0);
  const [status, setStatus] = useState("");
  const composing = useRef(false);
  useFormReset(input, () => {
    setValue(defaultValue);
    setText("");
  });

  const full = max != null && value.length >= max;
  const shown = useMemo(
    () =>
      (text.trim() ? options.filter((o) => matches([o.label, ...(o.keywords ?? [])].join(" "), text)) : options).map((o) =>
        full && !value.includes(o.value) ? { ...o, disabled: true } : o,
      ),
    [options, text, full, value],
  );
  const order = useMemo(() => displayOrder(shown), [shown]);
  const enabled = (i: number) => !!shown[i] && (!shown[i]!.disabled || value.includes(shown[i]!.value));
  const nav = (i: number) => !!shown[i]; // the limit still lets you land on (and hear) unavailable options
  const move = (i: number) => {
    setActive(i);
    setScrollKey((k) => k + 1);
  };
  useEffect(() => {
    if (open && text) setActive(step(order, enabled, -1, "first"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const label = (v: V) => options.find((o) => o.value === v)?.label ?? v;
  const say = (s: string) => {
    setStatus("");
    requestAnimationFrame(() => setStatus(s));
  };
  const toggle = (i: number) => {
    const o = shown[i];
    if (!o) return;
    if (value.includes(o.value)) {
      setValue(value.filter((v) => v !== o.value));
      say(`Removed ${o.label}. ${value.length - 1} selected.`);
    } else if (full) {
      say(maxMessage(max!));
    } else if (!o.disabled) {
      setValue([...value, o.value]);
      say(`Added ${o.label}. ${value.length + 1} selected.`);
    }
    setText("");
  };
  const remove = (v: V) => {
    setValue(value.filter((x) => x !== v));
    say(`Removed ${label(v)}. ${value.length - 1} selected.`);
    input.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isComposing(e) || composing.current || ctl.disabled) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) {
          setOpen(true);
          move(step(order, nav, -1, "first"));
        } else move(step(order, nav, active, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) {
          setOpen(true);
          move(step(order, nav, -1, "last"));
        } else move(step(order, nav, active, -1));
        break;
      case "PageDown":
      case "PageUp":
        if (open) {
          e.preventDefault();
          move(step(order, nav, active, e.key === "PageDown" ? 10 : -10));
        }
        break;
      case "Enter":
        if (open && active >= 0) {
          e.preventDefault();
          toggle(active);
        } else if (!open) {
          e.preventDefault();
          setOpen(true);
        }
        break;
      case "Backspace":
        if (text === "" && value.length) {
          e.preventDefault();
          remove(value[value.length - 1]!);
        }
        break;
      case "Escape":
        if (open || text) {
          e.preventDefault();
          e.stopPropagation();
          if (open) setOpen(false);
          else setText("");
        }
        break;
      case "Tab":
        setOpen(false);
        setText("");
        break;
    }
  };

  const field = (
    <div
      ref={box}
      className={cx("lk-control lk-multi", className)}
      data-size={size}
      data-invalid={isInvalid || undefined}
      data-disabled={ctl.disabled || undefined}
      data-focus={open ? "" : undefined}
      onPointerDown={(e) => {
        if (ctl.disabled) return;
        const t = e.target as HTMLElement;
        if (t.closest(".lk-fchip__x")) return;
        if (t !== input.current) e.preventDefault();
        input.current?.focus();
        if (!t.closest(".lk-fchip")) setOpen(!open || t === input.current ? true : false);
      }}
    >
      {value.length > 0 && (
        <span className="lk-multi__chips" role="list" aria-label="Selected">
          {value.map((v) => (
            <Chip key={v} label={label(v)} disabled={ctl.disabled} removeLabel={`Remove ${label(v)}`} onRemove={() => remove(v)} />
          ))}
        </span>
      )}
      <input
        ref={input}
        {...ctl}
        aria-describedby={[ctl["aria-describedby"], full ? reasonId : undefined].filter(Boolean).join(" ") || undefined}
        aria-label={aria["aria-label"]}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(listId, active) : undefined}
        autoComplete="off"
        spellCheck={false}
        className="lk-control__input lk-multi__input"
        placeholder={value.length ? "" : placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (!open) setOpen(true);
        }}
        onCompositionStart={() => (composing.current = true)}
        onCompositionEnd={() => (composing.current = false)}
        onBlur={() => {
          setOpen(false);
          setText("");
        }}
        onKeyDown={onKey}
      />
      <span className="lk-control__end">
        {max != null && (
          <span className="lk-multi__count" aria-hidden="true" data-full={full || undefined}>
            {value.length}/{max}
          </span>
        )}
        <span className="lk-sel__chev lk-multi__chev" aria-hidden="true">{Icons.chevronDown}</span>
      </span>
    </div>
  );

  return (
    <>
      <ListPopover open={open && !ctl.disabled} onOpenChange={setOpen} anchor={field} anchorRef={box}>
        {full && (
          <p id={reasonId} className="lk-multi__reason">
            {maxMessage(max!)}
          </p>
        )}
        <OptionList
          id={listId}
          options={shown}
          active={active}
          scrollKey={scrollKey}
          multiple
          isSelected={(v) => value.includes(v)}
          onActive={setActive}
          onPick={toggle}
          query={text}
          label={aria["aria-label"] ?? "Options"}
          disabledReasonId={full ? reasonId : undefined}
          empty={<div className="lk-listmsg" role="presentation">No matches for “{text}”</div>}
        />
      </ListPopover>
      {!open && full && (
        <span id={reasonId} className="lk-sr-only">
          {maxMessage(max!)}
        </span>
      )}
      <span id={statusId} className="lk-sr-only" role="status">
        {status}
      </span>
      {name && value.map((v) => <input key={v} type="hidden" name={name} value={v} disabled={ctl.disabled} />)}
    </>
  );
}

export interface TagInputProps {
  /** Tags (controlled). */
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
  /** Most tags allowed. */
  max?: number;
  /** Return an error message to reject a tag (e.g. an invalid email). */
  validate?: (tag: string) => string | null | undefined;
  /** Keys that turn the text into a tag, besides Enter. Default [","]. Pasted text is split on commas, semicolons and new lines. */
  separators?: string[];
  /** Allow the same tag twice. Default false (case-insensitive). */
  allowDuplicates?: boolean;
  /** Add the typed text as a tag when leaving the field. Default true. */
  addOnBlur?: boolean;
  placeholder?: string;
  /** Each tag is submitted as its own `name=value` pair. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** e.g. "email" for an invite list. */
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  className?: string;
}

/** Free-text chips (emails, keywords, skills). Enter or comma adds, paste adds many, Backspace removes the last. */
export function TagInput({
  value: valueProp,
  defaultValue = [],
  onValueChange,
  max,
  validate,
  separators = [","],
  allowDuplicates,
  addOnBlur = true,
  placeholder = "Add…",
  name,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  inputMode,
  className,
  ...aria
}: TagInputProps) {
  const [value, setValue] = useControllableState(valueProp, defaultValue, onValueChange, "TagInput");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const errId = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const composing = useRef(false);
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid: invalid || !!problem || undefined, required, disabled });
  useFormReset(input, () => {
    setValue(defaultValue);
    setText("");
    setProblem("");
  });
  const full = max != null && value.length >= max;

  const add = (raw: string[]): boolean => {
    const next = [...value];
    const errors: string[] = [];
    for (const r of raw) {
      const t = r.trim();
      if (!t) continue;
      if (max != null && next.length >= max) {
        errors.push(`You can add up to ${max}.`);
        break;
      }
      if (!allowDuplicates && next.some((x) => fold(x) === fold(t))) {
        errors.push(`“${t}” is already added.`);
        continue;
      }
      const err = validate?.(t);
      if (err) {
        errors.push(err);
        continue;
      }
      next.push(t);
    }
    const added = next.length - value.length;
    if (added) {
      setValue(next);
      setStatus(`Added ${added === 1 ? next[next.length - 1] : `${added} items`}. ${next.length} in total.`);
    }
    setProblem(errors[0] ?? "");
    return errors.length === 0;
  };
  const remove = (i: number) => {
    const t = value[i];
    setValue(value.filter((_, k) => k !== i));
    setStatus(`Removed ${t}.`);
    setProblem("");
    input.current?.focus();
  };

  return (
    <>
      <div
        className={cx("lk-control lk-multi lk-tags", className)}
        data-size={size}
        data-invalid={isInvalid || undefined}
        data-disabled={ctl.disabled || undefined}
        onPointerDown={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest(".lk-fchip__x") || t === input.current) return;
          e.preventDefault();
          input.current?.focus();
        }}
      >
        {value.length > 0 && (
          <span className="lk-multi__chips" role="list" aria-label="Added">
            {value.map((v, i) => (
              <Chip key={`${v}-${i}`} label={v} disabled={ctl.disabled} removeLabel={`Remove ${v}`} onRemove={() => remove(i)} />
            ))}
          </span>
        )}
        <input
          ref={input}
          {...ctl}
          aria-describedby={[problem ? errId : undefined, ctl["aria-describedby"]].filter(Boolean).join(" ") || undefined}
          aria-label={aria["aria-label"]}
          type="text"
          inputMode={inputMode}
          enterKeyHint="done"
          autoComplete="off"
          className="lk-control__input lk-multi__input"
          placeholder={full ? "" : placeholder}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            // Some mobile keyboards never send keydown for ",": split here too.
            const sep = separators.find((s) => s.length === 1 && v.endsWith(s));
            if (sep && !composing.current) {
              if (add([v.slice(0, -1)])) setText("");
              else setText(v.slice(0, -1));
            } else {
              setText(v);
              if (problem) setProblem("");
            }
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (!/[,;\n\t]/.test(t)) return;
            e.preventDefault();
            add((text + t).split(/[,;\n\t]+/));
            setText("");
          }}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          onKeyDown={(e) => {
            if (isComposing(e) || composing.current) return;
            if (e.key === "Enter" || (separators.includes(e.key) && e.key.length === 1)) {
              if (text.trim()) {
                e.preventDefault();
                if (add([text])) setText("");
              } else if (e.key !== "Enter") e.preventDefault();
            } else if (e.key === "Backspace" && text === "" && value.length) {
              e.preventDefault();
              remove(value.length - 1);
            }
          }}
          onBlur={() => {
            if (addOnBlur && text.trim() && add([text])) setText("");
          }}
        />
      </div>
      {problem && (
        <p id={errId} className="lk-tags__error" role="alert">
          {problem}
        </p>
      )}
      <span className="lk-sr-only" role="status">
        {status}
      </span>
      {name && value.map((v, i) => <input key={`${v}-${i}`} type="hidden" name={name} value={v} disabled={ctl.disabled} />)}
    </>
  );
}
