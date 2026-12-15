/**
 * Calendar dates as plain "YYYY-MM-DD" strings. No Date objects cross the API, so a
 * date never shifts by a day because of the viewer's (or server's) time zone. Maths is
 * done on UTC day numbers; strings compare correctly with < and >.
 */
import { useSyncExternalStore } from "react";

export type ISODate = string;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function parseISO(s: string | null | undefined): { y: number; m: number; d: number } | null {
  if (!s) return null;
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!r) return null;
  const y = +r[1]!, m = +r[2]!, d = +r[3]!;
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}
export const isISODate = (s: unknown): boolean => typeof s === "string" && parseISO(s) !== null;
export const toISO = (y: number, m: number, d: number): ISODate => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

const DAY = 86400000;
export const dayNumber = (iso: ISODate) => {
  const p = parseISO(iso)!;
  return Date.UTC(p.y, p.m - 1, p.d) / DAY;
};
export const fromDayNumber = (n: number): ISODate => {
  const t = new Date(n * DAY);
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
export const addDays = (iso: ISODate, n: number) => fromDayNumber(dayNumber(iso) + n);
/** Adds months, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso: ISODate, n: number): ISODate {
  const p = parseISO(iso)!;
  const idx = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return toISO(y, m, Math.min(p.d, daysInMonth(y, m)));
}
export const startOfMonth = (iso: ISODate) => iso.slice(0, 8) + "01";
export const endOfMonth = (iso: ISODate) => {
  const p = parseISO(iso)!;
  return toISO(p.y, p.m, daysInMonth(p.y, p.m));
};
export const sameMonth = (a: ISODate, b: ISODate) => a.slice(0, 7) === b.slice(0, 7);
/** 0 = Sunday … 6 = Saturday. */
export const weekday = (iso: ISODate) => new Date(dayNumber(iso) * DAY).getUTCDay();
export const daysBetween = (a: ISODate, b: ISODate) => dayNumber(b) - dayNumber(a);
export const minISO = (a: ISODate, b: ISODate) => (a < b ? a : b);
export const maxISO = (a: ISODate, b: ISODate) => (a > b ? a : b);
export const clampISO = (iso: ISODate, min?: ISODate | null, max?: ISODate | null) => (min && iso < min ? min : max && iso > max ? max : iso);

/** The viewer's local calendar date (not UTC). */
export function todayISO(now = new Date()): ISODate {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

const noop = () => () => {};
/** Today's date, safe for server rendering (pass `defaultMonth` if server and viewer may be on different days). */
export function useToday(): ISODate {
  return useSyncExternalStore(noop, todayISO, todayISO);
}

const navLocale = () => (typeof navigator !== "undefined" && navigator.language) || "en-US";
/** The browser's language, or "en-US" while server rendering and hydrating. */
export function useDefaultLocale(locale?: string): string {
  const nav = useSyncExternalStore(noop, navLocale, () => "en-US");
  return locale ?? nav;
}

// Regions whose week starts on Sunday or Saturday (CLDR); everyone else starts on Monday.
const SUN = "AG AS BD BR BS BT BW BZ CA CN CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW".split(" ");
const SAT = "AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY".split(" ");
/** First day of the week for a locale: 0 = Sunday, 1 = Monday, 6 = Saturday. */
export function firstDayOfWeek(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = l.getWeekInfo?.() ?? l.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
    const region = l.maximize().region ?? "";
    if (SUN.includes(region)) return 0;
    if (SAT.includes(region)) return 6;
  } catch {
    /* unknown locale: Monday */
  }
  return 1;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
export function dtf(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" });
    fmtCache.set(key, f);
  }
  return f;
}
const asDate = (iso: ISODate) => new Date(dayNumber(iso) * DAY);
export const formatDate = (iso: ISODate, locale: string, opts: Intl.DateTimeFormatOptions) => dtf(locale, opts).format(asDate(iso));
/** "Tuesday 8 December 2026" in the locale's order. */
export const formatLong = (iso: ISODate, locale: string) => formatDate(iso, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
/** "December 2026". */
export const formatMonthYear = (iso: ISODate, locale: string) => formatDate(iso, locale, { month: "long", year: "numeric" });
/** "08/12/2026" (en-IN), "12/08/2026" (en-US), "08.12.2026" (de-DE). */
export const formatNumeric = (iso: ISODate, locale: string) => formatDate(iso, locale, { day: "2-digit", month: "2-digit", year: "numeric" });

/** Day/month/year order and separator of the locale's numeric date, e.g. { order: ["day","month","year"], sep: "/" }. */
export function numericPattern(locale: string): { order: Array<"day" | "month" | "year">; sep: string; placeholder: string } {
  const parts = dtf(locale, { day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date(Date.UTC(2033, 10, 22)));
  const order = parts.filter((p) => p.type === "day" || p.type === "month" || p.type === "year").map((p) => p.type as "day" | "month" | "year");
  const sep = parts.find((p) => p.type === "literal")?.value.trim() || "/";
  const names = { day: "DD", month: "MM", year: "YYYY" };
  return { order: order.length === 3 ? order : ["day", "month", "year"], sep, placeholder: (order.length === 3 ? order : ["day", "month", "year"] as const).map((o) => names[o]).join(sep) };
}

/**
 * Reads a typed date in the locale's order: "8/12/2026", "08-12-26", "8.12.2026",
 * "2026-12-08" (ISO always works). Two-digit years mean 20xx (or 19xx when that is
 * more than 20 years in the future). Returns null for anything that isn't a real date.
 */
export function parseTyped(text: string, locale: string, today = todayISO()): ISODate | null {
  const t = text.trim();
  if (!t) return null;
  if (isISODate(t)) return t;
  const nums = t.split(/[^\d]+/).filter(Boolean);
  if (nums.length !== 3) {
    // "08122026" typed without separators.
    const digits = t.replace(/\D/g, "");
    if (digits.length === 8 && nums.length === 1) {
      const { order } = numericPattern(locale);
      const cut: Record<string, string> = {};
      let at = 0;
      for (const o of order) {
        const w = o === "year" ? 4 : 2;
        cut[o] = digits.slice(at, at + w);
        at += w;
      }
      return build(+cut.year!, +cut.month!, +cut.day!, today);
    }
    return null;
  }
  const { order } = numericPattern(locale);
  const v: Record<string, number> = {};
  order.forEach((o, i) => (v[o] = +nums[i]!));
  if (nums[0]!.length === 4) {
    // Year first regardless of locale (2026/12/08).
    return build(+nums[0]!, +nums[1]!, +nums[2]!, today);
  }
  return build(v.year!, v.month!, v.day!, today, nums[order.indexOf("year")]!.length);
}
function build(y: number, m: number, d: number, today: ISODate, yearDigits = 4): ISODate | null {
  if (yearDigits <= 2) {
    const ty = +today.slice(0, 4);
    y = 2000 + y;
    if (y > ty + 20) y -= 100;
  }
  if (!y || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return toISO(y, m, d);
}

/** Weekday names starting at `first`: [{ short: "M", long: "Monday" }, …]. */
export function weekdayNames(locale: string, first: number) {
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDays("2023-01-01", (first + i) % 7);
    return { short: formatDate(iso, locale, { weekday: "narrow" }), abbr: formatDate(iso, locale, { weekday: "short" }), long: formatDate(iso, locale, { weekday: "long" }) };
  });
}

/** Month names for a locale (January… or जनवरी…). */
export const monthNames = (locale: string, style: "long" | "short" = "long") => Array.from({ length: 12 }, (_, i) => formatDate(toISO(2023, i + 1, 1), locale, { month: style }));
