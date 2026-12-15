/**
 * Number and text helpers shared by every package (moved here from @aadi-ui/social in 2.3;
 * @aadi-ui/social re-exports them unchanged).
 */

/** "1.2K", "12M", "८.४ हज़ार" — short counts for display, in the user's locale. */
export function formatCount(n: number, locale?: string): string {
  if (!Number.isFinite(n)) return "";
  const v = Math.max(0, Math.floor(n));
  if (v < 1000) return new Intl.NumberFormat(locale).format(v);
  const unit = v >= 1e9 ? 1e9 : v >= 1e6 ? 1e6 : 1e3;
  const q = v / unit;
  // Truncate rather than round, so 999,950 shows "999K", never a premature "1M".
  const t = (q < 10 ? Math.floor(q * 10) / 10 : Math.floor(q)) * unit;
  try {
    return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(t);
  } catch {
    return `${t / unit}${unit === 1e9 ? "B" : unit === 1e6 ? "M" : "K"}`;
  }
}

/** Full number for screen readers and tooltips: "1,204 likes". */
export function fullCount(n: number, one: string, many: string, locale?: string): string {
  const v = Math.max(0, Math.floor(n));
  return `${new Intl.NumberFormat(locale).format(v)} ${v === 1 ? one : many}`;
}

/** "0:07", "1:05:09" */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/**
 * Up to two initials for a name: first and last word ("Mary Ann Lee" → "ML").
 * Keeps emoji and non-Latin letters whole; "?" for an empty name.
 */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = Array.from(parts[0]!)[0] ?? "";
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1]!)[0] ?? "" : "";
  return (first + last).toUpperCase();
}

function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** Text colour for a solid background: white where it reaches 4.5:1, otherwise a dark ink. */
export function readableInk(bg: string): string {
  const l = luminance(bg);
  return l == null || 1.05 / (l + 0.05) >= 4.5 ? "#fff" : "rgb(0 0 0 / 0.78)";
}
