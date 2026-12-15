import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Popover as P } from "radix-ui";
import { useControllableState, useFormReset } from "../../hooks";
import { useMedia, useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { useFieldControl } from "../field/Field";
import { Calendar, type DateRange } from "../calendar/Calendar";
import { addDays, addMonths, endOfMonth, formatLong, formatNumeric, numericPattern, parseTyped, startOfMonth, useDefaultLocale, useToday, dtf, dayNumber, type ISODate } from "../calendar/dates";
import { Icons } from "../shared/icons";
import { joinIds } from "../shared/text";
import type { FieldSize } from "../text-input/TextInput";
import "../shared/control.css";
import "./date-picker.css";

export interface DatePickerMessages {
  /** Typed text isn't a date. Receives the expected pattern, e.g. "DD/MM/YYYY". */
  invalid?: (pattern: string) => string;
  /** Before `min`. Receives the formatted min date. */
  tooEarly?: (min: string) => string;
  /** After `max`. */
  tooLate?: (max: string) => string;
  /** A date `isDateUnavailable` rejects. */
  unavailable?: (date: string) => string;
}

const defaultMessages: Required<DatePickerMessages> = {
  invalid: (p) => `Enter a real date, like ${p}.`,
  tooEarly: (d) => `Choose ${d} or later.`,
  tooLate: (d) => `Choose ${d} or earlier.`,
  unavailable: (d) => `${d} isn’t available. Choose another date.`,
};

export interface DatePickerProps {
  /** Chosen date, "YYYY-MM-DD" (controlled). null when empty. */
  value?: ISODate | null;
  defaultValue?: ISODate | null;
  /** Called with a valid date, or null when cleared. Typed text that isn't a valid date doesn't call it. */
  onValueChange?: (value: ISODate | null) => void;
  /** Calendar popover open (controlled). */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Earliest allowed date. */
  min?: ISODate;
  /** Latest allowed date. */
  max?: ISODate;
  /** Dates that can't be chosen (shown struck through; typing one gives a message). */
  isDateUnavailable?: (date: ISODate) => boolean;
  /** Locale for display, typing order (DD/MM vs MM/DD) and first weekday. Default: the browser's language. */
  locale?: string;
  firstDayOfWeek?: number;
  /** Submitted as "YYYY-MM-DD" in a hidden input. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  /** Default: the locale's pattern, e.g. "DD/MM/YYYY". */
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** Override the built-in typing error messages (for translation). */
  messages?: DatePickerMessages;
  /** Called when typed text becomes invalid (message) or valid again (null). */
  onInputError?: (message: string | null) => void;
  /** Show “Today” and “Clear” under the calendar. Default true. */
  showFooter?: boolean;
  className?: string;
}

/**
 * Date field: type the date in your locale's order, or pick it from a calendar
 * popover. Values are plain "YYYY-MM-DD". Range, unavailable and garbage input all get
 * a clear message.
 */
export function DatePicker({
  value: valueProp,
  defaultValue = null,
  onValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  min,
  max,
  isDateUnavailable,
  locale: localeProp,
  firstDayOfWeek,
  name,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  placeholder,
  messages,
  onInputError,
  showFooter = true,
  className,
  ...aria
}: DatePickerProps) {
  const locale = useDefaultLocale(localeProp);
  const today = useToday();
  const msg = { ...defaultMessages, ...messages };
  const pattern = useMemo(() => numericPattern(locale), [locale]);
  const [value, setValue] = useControllableState<ISODate | null>(valueProp, defaultValue, onValueChange, "DatePicker");
  const [open, setOpen] = useControllableState(openProp, defaultOpen, onOpenChange, "DatePicker");
  const [text, setText] = useState(value ? formatNumeric(value, locale) : "");
  const [problem, setProblem] = useState<string | null>(null);
  const editing = useRef(false);
  const input = useRef<HTMLInputElement | null>(null);
  const errId = useId();
  const reduced = useReducedMotion();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": joinIds(problem ? errId : undefined, aria["aria-describedby"]), invalid: invalid || !!problem || undefined, required, disabled });

  // Show the value in the locale's format whenever it (or the locale) changes from outside.
  useEffect(() => {
    if (!editing.current) setText(value ? formatNumeric(value, locale) : "");
  }, [value, locale]);
  useFormReset(input, () => {
    setValue(defaultValue);
    setText(defaultValue ? formatNumeric(defaultValue, locale) : "");
    report(null);
  });

  const report = (m: string | null) => {
    setProblem(m);
    onInputError?.(m);
  };
  const check = (d: ISODate): string | null => {
    if (min && d < min) return msg.tooEarly(formatLong(min, locale));
    if (max && d > max) return msg.tooLate(formatLong(max, locale));
    if (isDateUnavailable?.(d)) return msg.unavailable(formatLong(d, locale));
    return null;
  };
  const commitText = () => {
    editing.current = false;
    const t = text.trim();
    if (!t) {
      report(null);
      if (value !== null) setValue(null);
      return;
    }
    const d = parseTyped(t, locale, today);
    if (!d) {
      report(msg.invalid(pattern.placeholder));
      return;
    }
    const why = check(d);
    report(why);
    if (why) return;
    setText(formatNumeric(d, locale));
    if (d !== value) setValue(d);
  };

  const pick = (d: ISODate) => {
    editing.current = false;
    report(null);
    setValue(d);
    setText(formatNumeric(d, locale));
    setOpen(false);
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  };

  const box = useRef<HTMLDivElement>(null);
  return (
    <div className={cx("lk-datepicker", className)}>
      <P.Root open={open && !ctl.disabled} onOpenChange={setOpen}>
        <P.Anchor asChild>
          <div ref={box} className="lk-control lk-datefield" data-size={size} data-invalid={isInvalid || undefined} data-disabled={ctl.disabled || undefined}>
            <input
              ref={input}
              {...ctl}
              aria-label={aria["aria-label"]}
              className="lk-control__input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              placeholder={placeholder ?? pattern.placeholder}
              value={text}
              onChange={(e) => {
                editing.current = true;
                setText(e.target.value);
                if (problem) report(null);
              }}
              onBlur={commitText}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (editing.current) e.preventDefault();
                  commitText();
                } else if (e.key === "ArrowDown" && e.altKey) {
                  e.preventDefault();
                  setOpen(true);
                }
              }}
            />
            <span className="lk-control__end">
              <P.Trigger asChild>
                <button type="button" className="lk-ctlbtn" aria-label={value ? `Choose date, ${formatLong(value, locale)}` : "Choose date"} disabled={ctl.disabled}>
                  {Icons.calendar}
                </button>
              </P.Trigger>
            </span>
          </div>
        </P.Anchor>
        <P.Portal>
          <P.Content
            className="lk-popover lk-glass lk-datepop"
            data-still={reduced || undefined}
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={10}
            aria-label="Choose date"
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              input.current?.focus({ preventScroll: true });
            }}
          >
            <Calendar
              autoFocus
              value={value}
              onValueChange={pick}
              min={min}
              max={max}
              isDateUnavailable={isDateUnavailable}
              locale={locale}
              firstDayOfWeek={firstDayOfWeek}
              defaultMonth={value ?? (min && today < min ? min : max && today > max ? max : today)}
              footer={
                showFooter ? (
                  <>
                    <button type="button" className="lk-datepop__link" disabled={!!check(today)} onClick={() => pick(today)}>
                      Today
                    </button>
                    {value && !required && (
                      <button
                        type="button"
                        className="lk-datepop__link"
                        onClick={() => {
                          setValue(null);
                          setText("");
                          setOpen(false);
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </>
                ) : undefined
              }
            />
          </P.Content>
        </P.Portal>
      </P.Root>
      {problem && (
        <p id={errId} className="lk-datepicker__error" role="alert">
          {problem}
        </p>
      )}
      {name && <input type="hidden" name={name} value={value ?? ""} disabled={ctl.disabled} />}
    </div>
  );
}

export interface RangePreset {
  label: string;
  /** The range, or a function of today's date. */
  range: DateRange | ((today: ISODate) => DateRange);
}

/** Last 7 days, Last 30 days, This month, Last month, Next 7 days. */
export const defaultRangePresets: RangePreset[] = [
  { label: "Today", range: (t) => ({ start: t, end: t }) },
  { label: "Last 7 days", range: (t) => ({ start: addDays(t, -6), end: t }) },
  { label: "Last 30 days", range: (t) => ({ start: addDays(t, -29), end: t }) },
  { label: "This month", range: (t) => ({ start: startOfMonth(t), end: endOfMonth(t) }) },
  { label: "Last month", range: (t) => ({ start: startOfMonth(addMonths(t, -1)), end: endOfMonth(addMonths(t, -1)) }) },
  { label: "Next 7 days", range: (t) => ({ start: t, end: addDays(t, 6) }) },
];

export interface DateRangePickerProps {
  /** Chosen range (controlled). */
  value?: DateRange;
  defaultValue?: DateRange;
  /** Called when both ends are chosen (or a preset is picked, or it's cleared). */
  onValueChange?: (range: DateRange) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  min?: ISODate;
  max?: ISODate;
  isDateUnavailable?: (date: ISODate) => boolean;
  locale?: string;
  firstDayOfWeek?: number;
  /** Quick picks beside the calendar. Pass [] to hide. Default: Today, Last 7 days, Last 30 days, This month, Last month, Next 7 days. */
  presets?: RangePreset[];
  /** Months shown. Default: 2 on wide screens, 1 on narrow ones. */
  numberOfMonths?: 1 | 2;
  /** Hidden input names for the start and end ("YYYY-MM-DD"). */
  startName?: string;
  endName?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: FieldSize;
  id?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  className?: string;
}

/**
 * Pick a start and end date: two months side by side on wide screens, a live preview
 * of the range while hovering or moving with the keyboard, and presets.
 */
export function DateRangePicker({
  value: valueProp,
  defaultValue = { start: null, end: null },
  onValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  min,
  max,
  isDateUnavailable,
  locale: localeProp,
  firstDayOfWeek,
  presets = defaultRangePresets,
  numberOfMonths,
  startName,
  endName,
  required,
  disabled,
  invalid,
  size = "md",
  id,
  placeholder = "Choose dates",
  className,
  ...aria
}: DateRangePickerProps) {
  const locale = useDefaultLocale(localeProp);
  const today = useToday();
  const wide = useMedia("(min-width: 720px)");
  const months = numberOfMonths ?? (wide ? 2 : 1);
  const [value, setValue] = useControllableState<DateRange>(valueProp, defaultValue, onValueChange, "DateRangePicker");
  const [open, setOpenState] = useControllableState(openProp, defaultOpen, onOpenChange, "DateRangePicker");
  const [draft, setDraft] = useState<DateRange>(value);
  const [calKey, setCalKey] = useState(0);
  const btn = useRef<HTMLButtonElement | null>(null);
  const valueId = useId();
  const reduced = useReducedMotion();
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": aria["aria-describedby"], invalid, required, disabled });
  useFormReset(btn, () => setValue(defaultValue));
  const setOpen = (o: boolean) => {
    if (o) {
      setDraft(value);
      setCalKey((k) => k + 1);
    }
    setOpenState(o);
  };

  const resolve = (p: RangePreset) => (typeof p.range === "function" ? p.range(today) : p.range);
  const label = (r: DateRange) => {
    if (!r.start) return null;
    if (!r.end) return formatNumeric(r.start, locale);
    const f = dtf(locale, { day: "numeric", month: "short", year: "numeric" });
    const a = new Date(dayNumber(r.start) * 86400000);
    const b = new Date(dayNumber(r.end) * 86400000);
    return typeof f.formatRange === "function" ? f.formatRange(a, b) : `${f.format(a)} – ${f.format(b)}`;
  };
  const nights = value.start && value.end ? dayNumber(value.end) - dayNumber(value.start) + 1 : 0;
  const shown = label(value);
  const spoken = value.start && value.end ? `${formatLong(value.start, locale)} to ${formatLong(value.end, locale)}, ${nights} ${nights === 1 ? "day" : "days"}` : "";
  const commit = (r: DateRange) => {
    setValue(r);
    setDraft(r);
    setOpen(false);
  };

  return (
    <div className={cx("lk-datepicker", className)}>
      <P.Root open={open && !ctl.disabled} onOpenChange={setOpen}>
        <P.Trigger asChild>
          <button
            ref={btn}
            type="button"
            id={ctl.id}
            className="lk-control lk-sel lk-rangefield"
            data-size={size}
            data-invalid={isInvalid || undefined}
            data-disabled={ctl.disabled || undefined}
            data-placeholder={!shown || undefined}
            data-focus={open ? "" : undefined}
            disabled={ctl.disabled}
            aria-label={aria["aria-label"]}
            aria-describedby={joinIds(valueId, ctl["aria-describedby"])}
            aria-invalid={ctl["aria-invalid"]}
            aria-errormessage={ctl["aria-errormessage"]}
            aria-haspopup="dialog"
          >
            <span className="lk-control__icon">{Icons.calendar}</span>
            <span className="lk-sel__value">{shown ?? placeholder}</span>
            {nights > 0 && <span className="lk-rangefield__n" aria-hidden="true">{nights} {nights === 1 ? "day" : "days"}</span>}
            <span id={valueId} className="lk-sr-only">{spoken}</span>
            <span className="lk-sel__chev" aria-hidden="true">{Icons.chevronDown}</span>
          </button>
        </P.Trigger>
        <P.Portal>
          <P.Content
            className="lk-popover lk-glass lk-datepop lk-rangepop"
            data-still={reduced || undefined}
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={10}
            aria-label="Choose dates"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            {presets.length > 0 && (
              <div className="lk-rangepop__presets" role="group" aria-label="Quick ranges">
                {presets.map((p) => {
                  const r = resolve(p);
                  const on = r.start === value.start && r.end === value.end;
                  return (
                    <button key={p.label} type="button" className="lk-rangepop__preset" aria-pressed={on} onClick={() => commit(r)}>
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="lk-rangepop__cal">
              <Calendar
                key={calKey}
                autoFocus
                selectionMode="range"
                rangeValue={draft}
                onRangeValueChange={(r) => {
                  setDraft(r);
                  if (r.start && r.end) setTimeout(() => commit(r), reduced ? 0 : 160);
                }}
                min={min}
                max={max}
                isDateUnavailable={isDateUnavailable}
                locale={locale}
                firstDayOfWeek={firstDayOfWeek}
                numberOfMonths={months}
                defaultMonth={draft.start ?? today}
                footer={
                  <>
                    <span className="lk-rangepop__hint" aria-live="polite">
                      {draft.start && !draft.end ? `Start: ${formatLong(draft.start, locale)}. Now choose the end date.` : draft.start && draft.end ? (label(draft) as ReactNode) : "Choose the start date."}
                    </span>
                    {(value.start || draft.start) && !required && (
                      <button type="button" className="lk-datepop__link" onClick={() => commit({ start: null, end: null })}>
                        Clear
                      </button>
                    )}
                  </>
                }
              />
            </div>
          </P.Content>
        </P.Portal>
      </P.Root>
      {startName && <input type="hidden" name={startName} value={value.start ?? ""} disabled={ctl.disabled} />}
      {endName && <input type="hidden" name={endName} value={value.end ?? ""} disabled={ctl.disabled} />}
    </div>
  );
}
