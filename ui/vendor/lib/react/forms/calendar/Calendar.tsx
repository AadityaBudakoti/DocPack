import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useControllableState } from "../../hooks";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { Icons } from "../shared/icons";
import {
  addDays,
  addMonths,
  clampISO,
  daysInMonth,
  firstDayOfWeek,
  formatLong,
  formatMonthYear,
  monthNames,
  parseISO,
  startOfMonth,
  toISO,
  useDefaultLocale,
  useToday,
  weekday,
  weekdayNames,
  type ISODate,
} from "./dates";
import "./calendar.css";

export interface DateRange {
  start: ISODate | null;
  end: ISODate | null;
}

export interface CalendarProps {
  /** "single" picks one date; "range" picks a start and an end with a hover preview. */
  selectionMode?: "single" | "range";
  /** Chosen date, "YYYY-MM-DD" (controlled, single mode). */
  value?: ISODate | null;
  defaultValue?: ISODate | null;
  onValueChange?: (value: ISODate) => void;
  /** Chosen range (controlled, range mode). `end` is null while the second click is pending. */
  rangeValue?: DateRange;
  defaultRangeValue?: DateRange;
  onRangeValueChange?: (range: DateRange) => void;
  /** Any date in the month shown first (controlled). */
  month?: ISODate;
  /** Month shown first. Default: the chosen date's month, else today's. */
  defaultMonth?: ISODate;
  onMonthChange?: (month: ISODate) => void;
  /** Earliest choosable date. */
  min?: ISODate;
  /** Latest choosable date. */
  max?: ISODate;
  /** Return true for dates that can't be chosen (holidays, booked days). They stay focusable and say “unavailable”. */
  isDateUnavailable?: (date: ISODate) => boolean;
  /** BCP 47 locale for names and the first day of the week. Default: the browser's language. */
  locale?: string;
  /** Override the first day of the week (0 = Sunday … 6 = Saturday). Default: from the locale. */
  firstDayOfWeek?: number;
  /** Months side by side (2 for range pickers on wide screens). */
  numberOfMonths?: 1 | 2;
  /** Move focus to the focused day on mount (used inside pickers). */
  autoFocus?: boolean;
  /** Accessible name. Default: the visible month. */
  "aria-label"?: string;
  /** Show the month/year jump button in the header. Default true. */
  monthYearJump?: boolean;
  /** Extra content under the grid (e.g. a “Today” button). */
  footer?: ReactNode;
  className?: string;
}

const inRange = (d: ISODate, a: ISODate, b: ISODate) => (a <= b ? d >= a && d <= b : d >= b && d <= a);

/**
 * Month grid following the WAI-ARIA date picker pattern: arrows move by day/week,
 * Home/End to the week's ends, Page Up/Down by month (Shift: year), Enter/Space choose.
 * Dates are plain "YYYY-MM-DD" strings (no time-zone surprises).
 */
export function Calendar({
  selectionMode = "single",
  value: valueProp,
  defaultValue = null,
  onValueChange,
  rangeValue,
  defaultRangeValue = { start: null, end: null },
  onRangeValueChange,
  month: monthProp,
  defaultMonth,
  onMonthChange,
  min,
  max,
  isDateUnavailable,
  locale: localeProp,
  firstDayOfWeek: firstProp,
  numberOfMonths = 1,
  autoFocus,
  monthYearJump = true,
  footer,
  className,
  ...aria
}: CalendarProps) {
  const locale = useDefaultLocale(localeProp);
  const today = useToday();
  const [value, setValue] = useControllableState<ISODate | null>(valueProp, defaultValue, (v) => v && onValueChange?.(v), "Calendar");
  const [range, setRange] = useControllableState<DateRange>(rangeValue, defaultRangeValue, onRangeValueChange, "Calendar");
  const anchorDate = selectionMode === "range" ? (range.start ?? null) : value;
  const [month, setMonthState] = useControllableState<ISODate>(monthProp && startOfMonth(monthProp), startOfMonth(defaultMonth ?? anchorDate ?? clampISO(today, min, max)), onMonthChange, "Calendar");
  const [focused, setFocused] = useState<ISODate>(() => anchorDate ?? clampISO(sameMonthAs(today, month) ? today : month, min, max));
  const [hover, setHover] = useState<ISODate | null>(null);
  const [view, setView] = useState<"days" | "months">("days");
  const gridRef = useRef<HTMLDivElement>(null);
  const wantFocus = useRef(!!autoFocus);
  const reduced = useReducedMotion();
  const id = useId();
  const first = firstProp ?? firstDayOfWeek(locale);
  const names = useMemo(() => weekdayNames(locale, first), [locale, first]);
  const lastMonth = addMonths(month, numberOfMonths - 1);
  const [dir, setDir] = useState<0 | 1 | -1>(0);

  const setMonth = (m: ISODate) => {
    const s = startOfMonth(m);
    if (s !== month) setDir(s > month ? 1 : -1);
    setMonthState(s);
  };
  // Keep the focused day inside the visible months when the month changes from outside.
  useEffect(() => {
    if (focused < month || focused > addDays(addMonths(lastMonth, 1), -1)) setFocused(clampISO(anchorDate && anchorDate >= month && anchorDate.slice(0, 7) <= lastMonth.slice(0, 7) ? anchorDate : month, min, max));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-date="${focused}"]`);
    el?.focus({ preventScroll: true });
  });

  const unavailable = (d: ISODate) => (min != null && d < min) || (max != null && d > max) || !!isDateUnavailable?.(d);

  const focusDate = (d: ISODate) => {
    const next = clampISO(d, min, max);
    setFocused(next);
    if (next < month) setMonth(next);
    else if (next.slice(0, 7) > lastMonth.slice(0, 7)) setMonth(addMonths(next, -(numberOfMonths - 1)));
    wantFocus.current = true;
  };

  const choose = (d: ISODate) => {
    if (unavailable(d)) return;
    setFocused(d);
    if (selectionMode === "single") {
      setValue(d);
      return;
    }
    if (!range.start || range.end) setRange({ start: d, end: null });
    else {
      // Unavailable days inside the span are allowed (e.g. a holiday in a trip); the app decides.
      const [a, b] = d < range.start ? [d, range.start] : [range.start, d];
      setRange({ start: a, end: b });
      setHover(null);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const k = e.key;
    const rtl = (e.currentTarget as HTMLElement).closest("[dir]")?.getAttribute("dir") === "rtl";
    const h = rtl ? -1 : 1;
    let next: ISODate | null = null;
    if (k === "ArrowRight") next = addDays(focused, h);
    else if (k === "ArrowLeft") next = addDays(focused, -h);
    else if (k === "ArrowDown") next = addDays(focused, 7);
    else if (k === "ArrowUp") next = addDays(focused, -7);
    else if (k === "Home") next = addDays(focused, -((weekday(focused) - first + 7) % 7));
    else if (k === "End") next = addDays(focused, 6 - ((weekday(focused) - first + 7) % 7));
    else if (k === "PageUp") next = addMonths(focused, e.shiftKey ? -12 : -1);
    else if (k === "PageDown") next = addMonths(focused, e.shiftKey ? 12 : 1);
    else if (k === "Enter" || k === " ") {
      e.preventDefault();
      choose(focused);
      return;
    }
    if (next) {
      e.preventDefault();
      focusDate(next);
      if (selectionMode === "range" && range.start && !range.end) setHover(clampISO(next, min, max));
    }
  };

  const canPrev = !min || startOfMonth(min) < month;
  const canNext = !max || startOfMonth(max) > lastMonth;
  const preview = selectionMode === "range" && range.start && !range.end && hover ? hover : null;

  const renderMonth = (m: ISODate, idx: number) => {
    const p = parseISO(m)!;
    const lead = (weekday(m) - first + 7) % 7;
    const total = daysInMonth(p.y, p.m);
    const cells: Array<ISODate | null> = [...Array<null>(lead).fill(null), ...Array.from({ length: total }, (_, i) => toISO(p.y, p.m, i + 1))];
    while (cells.length < 42) cells.push(null);
    const rows = Array.from({ length: 6 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
    const titleId = `${id}-t${idx}`;
    return (
      <div className="lk-cal__month" key={m}>
        <div className="lk-cal__head">
          {idx === 0 ? (
            <button type="button" className="lk-cal__nav" aria-label="Previous month" disabled={!canPrev || view === "months"} onClick={() => setMonth(addMonths(month, -1))}>
              {Icons.chevronLeft}
            </button>
          ) : (
            <span className="lk-cal__navspace" />
          )}
          {idx === 0 && monthYearJump ? (
            <button type="button" className="lk-cal__title lk-cal__title--btn" aria-expanded={view === "months"} aria-label={`${formatMonthYear(m, locale)}. ${view === "months" ? "Back to days" : "Choose month and year"}`} onClick={() => setView(view === "days" ? "months" : "days")}>
              <span id={titleId} aria-live="polite">{formatMonthYear(m, locale)}</span>
              <span className="lk-cal__titlechev" data-open={view === "months" || undefined}>{Icons.chevronRight}</span>
            </button>
          ) : (
            <span id={titleId} className="lk-cal__title" aria-live="polite">
              {formatMonthYear(m, locale)}
            </span>
          )}
          {idx === numberOfMonths - 1 ? (
            <button type="button" className="lk-cal__nav" aria-label="Next month" disabled={!canNext || view === "months"} onClick={() => setMonth(addMonths(month, 1))}>
              {Icons.chevronRight}
            </button>
          ) : (
            <span className="lk-cal__navspace" />
          )}
        </div>
        {view === "days" ? (
          <table role="grid" className="lk-cal__grid" aria-labelledby={titleId} data-dir={reduced ? 0 : dir} key={reduced ? "g" : m}>
            <thead>
              <tr>
                {names.map((n) => (
                  <th key={n.long} scope="col" abbr={n.long}>
                    <span aria-hidden="true">{n.short}</span>
                    <span className="lk-sr-only">{n.long}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((d, c) => {
                    if (!d) return <td key={c} role="gridcell" className="lk-cal__blank" />;
                    const off = unavailable(d);
                    const sel = selectionMode === "single" ? d === value : d === range.start || d === range.end;
                    const isStart = selectionMode === "range" && d === range.start;
                    const isEnd = selectionMode === "range" && (d === range.end || (!range.end && preview != null && d === preview));
                    const between =
                      selectionMode === "range" &&
                      ((range.start && range.end && d > range.start && d < range.end) || (range.start && !range.end && preview && inRange(d, range.start, preview) && d !== range.start && d !== preview));
                    const previewEdge = preview && !range.end && (d === preview || d === range.start);
                    const spanStart = selectionMode === "range" && range.start && (range.end || preview) ? (range.end ? range.start : preview! < range.start ? preview : range.start) : null;
                    const spanEnd = selectionMode === "range" && range.start && (range.end || preview) ? (range.end ? range.end : preview! < range.start ? range.start : preview) : null;
                    return (
                      <td
                        key={c}
                        role="gridcell"
                        aria-selected={sel || (between ? true : undefined) || undefined}
                        className="lk-cal__cell"
                        data-between={between || undefined}
                        data-span-start={(spanStart && d === spanStart && spanEnd !== spanStart) || undefined}
                        data-span-end={(spanEnd && d === spanEnd && spanEnd !== spanStart) || undefined}
                        data-preview={(preview && !range.end && (between || previewEdge)) || undefined}
                      >
                        <button
                          type="button"
                          tabIndex={d === focused ? 0 : -1}
                          data-date={d}
                          className="lk-cal__day"
                          data-selected={sel || (isStart || isEnd ? true : undefined) || undefined}
                          data-today={d === today || undefined}
                          aria-current={d === today ? "date" : undefined}
                          aria-pressed={sel}
                          aria-disabled={off || undefined}
                          data-blocked={(off && !!isDateUnavailable?.(d)) || undefined}
                          aria-label={`${formatLong(d, locale)}${d === today ? ", today" : ""}${isStart && range.end ? ", start of range" : ""}${d === range.end ? ", end of range" : ""}${off ? ", unavailable" : ""}`}
                          onClick={() => choose(d)}
                          onFocus={() => setFocused(d)}
                          onPointerEnter={() => selectionMode === "range" && range.start && !range.end && setHover(d)}
                          onKeyDown={onKey}
                        >
                          {parseISO(d)!.d.toLocaleString(locale)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <MonthYear locale={locale} month={month} min={min} max={max} onPick={(m) => { setMonth(m); setFocused(clampISO(addDays(m, Math.min(parseISO(focused)!.d, daysInMonth(parseISO(m)!.y, parseISO(m)!.m)) - 1), min, max)); setView("days"); wantFocus.current = true; }} />
        )}
      </div>
    );
  };

  return (
    <div
      ref={gridRef}
      className={cx("lk-cal", className)}
      data-months={numberOfMonths}
      data-mode={selectionMode}
      role="group"
      aria-label={aria["aria-label"] ?? (numberOfMonths > 1 ? `${formatMonthYear(month, locale)} to ${formatMonthYear(lastMonth, locale)}` : formatMonthYear(month, locale))}
      onPointerLeave={() => setHover(null)}
    >
      <div className="lk-cal__months" data-view={view}>{Array.from({ length: view === "months" ? 1 : numberOfMonths }, (_, i) => renderMonth(addMonths(month, i), i))}</div>
      {footer && <div className="lk-cal__foot">{footer}</div>}
    </div>
  );
}

function sameMonthAs(a: ISODate, b: ISODate) {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** Month/year jump: a year selector and twelve month buttons. */
function MonthYear({ locale, month, min, max, onPick }: { locale: string; month: ISODate; min?: ISODate; max?: ISODate; onPick: (m: ISODate) => void }) {
  const p = parseISO(month)!;
  const [year, setYear] = useState(p.y);
  const names = useMemo(() => monthNames(locale, "short"), [locale]);
  const longNames = useMemo(() => monthNames(locale, "long"), [locale]);
  const lo = min ? +min.slice(0, 4) : p.y - 100;
  const hi = max ? +max.slice(0, 4) : p.y + 20;
  const years = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-current]")?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="lk-cal__my" ref={ref}>
      <label className="lk-cal__year">
        <span className="lk-sr-only">Year</span>
        <select value={year} onChange={(e) => setYear(+e.target.value)}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y.toLocaleString(locale, { useGrouping: false })}
            </option>
          ))}
        </select>
        <span aria-hidden="true">{Icons.chevronDown}</span>
      </label>
      <div className="lk-cal__mgrid" role="group" aria-label="Month">
        {names.map((n, i) => {
          const m = toISO(year, i + 1, 1);
          const off = (min != null && toISO(year, i + 1, daysInMonth(year, i + 1)) < min) || (max != null && m > max);
          const current = year === p.y && i + 1 === p.m;
          return (
            <button
              key={n}
              type="button"
              className="lk-cal__mbtn"
              data-current={current || undefined}
              aria-pressed={current}
              disabled={off}
              onClick={() => onPick(m)}
            >
              <span aria-hidden="true">{n}</span>
              <span className="lk-sr-only">{`${longNames[i]} ${year}`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
