import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { cx } from "../../utils";
import { useFieldControl } from "../field/Field";
import { useDefaultLocale } from "../calendar/dates";
import { Icons } from "../shared/icons";
import { ListPopover, OptionList, optionId, type ListOption } from "../shared/listbox";
import { joinIds } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "../date-picker/date-picker.css";
import "./time-picker.css";

const toMin = (t: string) => {
  const r = /^(\d{1,2}):(\d{2})$/.exec(t);
  return r ? +r[1]! * 60 + +r[2]! : NaN;
};
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Whether a locale shows times on a 12-hour clock. */
export function uses12Hour(locale: string): boolean {
  try {
    const hc = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
    return hc === "h11" || hc === "h12";
  } catch {
    return false;
  }
}

/** Formats "HH:MM" for a locale ("9:30 pm", "21:30"). */
export function formatTime(t: string, locale: string, hour12?: boolean): string {
  const m = toMin(t);
  if (Number.isNaN(m)) return t;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", hour12: hour12 ?? uses12Hour(locale), timeZone: "UTC" }).format(new Date(Date.UTC(2020, 0, 1, Math.floor(m / 60), m % 60)));
}

/**
 * Reads typed times: "9", "930", "9:30", "9.30", "9:30 pm", "9p", "21:30", "12am".
 * Without am/pm on a 12-hour clock, 1–6 are read as afternoon only when `pmGuess` (default
 * false). Returns "HH:MM" or null.
 */
export function parseTime(text: string, hour12 = false): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return null;
  // Indic / other numerals → ASCII.
  const ascii = t.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  const r = /^(\d{1,2})(?:[:.h]?(\d{2}))?(a|am|p|pm|a\.m\.|p\.m\.)?$/.exec(ascii);
  if (!r) return null;
  let h = +r[1]!;
  const m = r[2] ? +r[2] : 0;
  const ap = r[3]?.[0];
  if (m > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === "a") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h > 23) return null;
  void hour12;
  return fromMin(h * 60 + m);
}

export interface TimePickerProps {
  /** "HH:MM", 24-hour (controlled). Display follows the locale. */
  value?: string | null;
  defaultValue?: string | null;
  /** Called with "HH:MM" or null when cleared. */
  onValueChange?: (value: string | null) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 12 or 24-hour display. Default: the locale's habit (en-IN/en-US 12h, de-DE 24h). */
  hourCycle?: 12 | 24;
  /** Minutes between suggestions. Default 15. Typed times don't have to be on a step. */
  step?: number;
  /** Earliest allowed, "HH:MM". */
  min?: string;
  /** Latest allowed, "HH:MM". */
  max?: string;
  locale?: string;
  /** Submitted as "HH:MM". */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** Called with a message when typed text is invalid or out of range, null when fixed. */
  onInputError?: (message: string | null) => void;
  className?: string;
}

/** Time field: type it (“930p”, “21:30”) or pick from a list at your step. Locale-aware 12/24 h. */
export function TimePicker({
  value: valueProp,
  defaultValue = null,
  onValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  hourCycle,
  step: stepMin = 15,
  min,
  max,
  locale: localeProp,
  name,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  placeholder,
  onInputError,
  className,
  ...aria
}: TimePickerProps) {
  const locale = useDefaultLocale(localeProp);
  const h12 = hourCycle ? hourCycle === 12 : uses12Hour(locale);
  const fmt = (t: string) => formatTime(t, locale, h12);
  const [value, setValue] = useControllableState<string | null>(valueProp, defaultValue, onValueChange, "TimePicker");
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange, "TimePicker");
  const [text, setText] = useState(value ? fmt(value) : "");
  const [problem, setProblem] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [scrollKey, setScrollKey] = useState(0);
  const editing = useRef(false);
  const input = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const errId = useId();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": joinIds(problem ? errId : undefined, aria["aria-describedby"]), invalid: invalid || !!problem || undefined, required, disabled });

  useEffect(() => {
    if (!editing.current) setText(value ? fmt(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, locale, h12]);
  useFormReset(input, () => {
    setValue(defaultValue);
    setText(defaultValue ? fmt(defaultValue) : "");
    report(null);
  });

  const lo = min ? toMin(min) : 0;
  const hi = max ? toMin(max) : 24 * 60 - 1;
  const options = useMemo<ListOption[]>(() => {
    const out: ListOption[] = [];
    const s = Math.max(1, stepMin);
    for (let m = Math.ceil(lo / s) * s; m <= hi; m += s) out.push({ value: fromMin(m), label: formatTime(fromMin(m), locale, h12) });
    return out;
  }, [lo, hi, stepMin, locale, h12]);

  const report = (m: string | null) => {
    setProblem(m);
    onInputError?.(m);
  };
  const nearest = (t: string) => {
    const m = toMin(t);
    let best = 0;
    options.forEach((o, i) => {
      if (Math.abs(toMin(o.value) - m) < Math.abs(toMin(options[best]!.value) - m)) best = i;
    });
    return options.length ? best : -1;
  };
  const move = (i: number) => {
    setActive(i);
    setScrollKey((k) => k + 1);
  };
  const commit = (t: string | null) => {
    editing.current = false;
    if (t === null) {
      report(null);
      if (value !== null) setValue(null);
      setText("");
      return;
    }
    const m = toMin(t);
    if (m < lo) return report(`Choose ${fmt(fromMin(lo))} or later.`);
    if (m > hi) return report(`Choose ${fmt(fromMin(hi))} or earlier.`);
    report(null);
    setText(fmt(t));
    if (t !== value) setValue(t);
  };
  const commitText = () => {
    const raw = text.trim();
    if (!raw) return commit(null);
    const t = parseTime(raw, h12);
    if (!t) {
      editing.current = false;
      return report(`Enter a time like ${fmt("09:30")}${h12 ? "" : ""}.`);
    }
    commit(t);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        if (!open) {
          setOpen(true);
          const p = parseTime(text, h12) ?? value;
          move(p ? nearest(p) : 0);
        } else move(Math.max(0, Math.min(options.length - 1, active + d)));
        break;
      }
      case "PageDown":
      case "PageUp":
        if (open) {
          e.preventDefault();
          move(Math.max(0, Math.min(options.length - 1, active + (e.key === "PageDown" ? 4 : -4))));
        }
        break;
      case "Home":
      case "End":
        if (open) {
          e.preventDefault();
          move(e.key === "Home" ? 0 : options.length - 1);
        }
        break;
      case "Enter":
        e.preventDefault();
        if (open && active >= 0 && !editing.current) {
          commit(options[active]!.value);
          setOpen(false);
        } else {
          commitText();
          setOpen(false);
        }
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        break;
    }
  };

  const field = (
    <div ref={box} className="lk-control lk-timefield" data-size={size} data-invalid={isInvalid || undefined} data-disabled={ctl.disabled || undefined}>
      <span className="lk-control__icon">{Icons.clock}</span>
      <input
        ref={input}
        {...ctl}
        aria-label={aria["aria-label"]}
        className="lk-control__input"
        type="text"
        role="combobox"
        aria-autocomplete="none"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(listId, active) : undefined}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder ?? fmt("09:30")}
        value={text}
        onChange={(e) => {
          editing.current = true;
          setText(e.target.value);
          if (problem) report(null);
          const p = parseTime(e.target.value, h12);
          if (p && open) move(nearest(p));
        }}
        onClick={() => {
          if (!open && !ctl.disabled) {
            setOpen(true);
            move(value ? nearest(value) : nearest("09:00"));
          }
        }}
        onBlur={() => {
          setOpen(false);
          commitText();
        }}
        onKeyDown={onKey}
      />
    </div>
  );

  return (
    <div className={cx("lk-datepicker", className)}>
      <ListPopover open={open && !ctl.disabled} onOpenChange={setOpen} anchor={field} anchorRef={box} className="lk-timepop">
        <OptionList
          id={listId}
          options={options}
          active={active}
          scrollKey={scrollKey}
          isSelected={(v) => v === value}
          onActive={setActive}
          onPick={(i) => {
            commit(options[i]!.value);
            setOpen(false);
          }}
          label="Times"
        />
      </ListPopover>
      {problem && (
        <p id={errId} className="lk-datepicker__error" role="alert">
          {problem}
        </p>
      )}
      {name && <input type="hidden" name={name} value={value ?? ""} disabled={ctl.disabled} />}
    </div>
  );
}
