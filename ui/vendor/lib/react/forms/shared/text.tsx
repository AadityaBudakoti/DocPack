import type { ReactNode } from "react";

/**
 * Folds a string for matching: lower case, accents removed ("Café" → "cafe"), so
 * "sao paulo" finds "São Paulo". Returns the folded text and, for every folded
 * character, the index of the original character it came from (for highlighting).
 */
export function foldWithMap(s: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let i = 0;
  for (const ch of s) {
    const f = ch.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    text += f;
    i += ch.length;
  }
  map.push(s.length);
  return { text, map };
}

export const fold = (s: string) => foldWithMap(s).text;

/** True when every word of the query appears in the text (any order). */
export function matches(text: string, query: string): boolean {
  const q = fold(query).trim();
  if (!q) return true;
  const t = fold(text);
  return q.split(/\s+/).every((w) => t.includes(w));
}

/** Wraps the first match of the query in <mark>, preserving the original characters. */
export function highlight(label: string, query: string): ReactNode {
  const q = fold(query).trim();
  if (!q) return label;
  const { text, map } = foldWithMap(label);
  const at = text.indexOf(q);
  if (at < 0) return label;
  const start = map[at] ?? 0;
  const end = map[at + q.length] ?? label.length;
  return (
    <>
      {label.slice(0, start)}
      <mark className="lk-hl">{label.slice(start, end)}</mark>
      {label.slice(end)}
    </>
  );
}

/** Joins ids for aria-describedby, dropping empties. Returns undefined when nothing is left. */
export const joinIds = (...ids: Array<string | false | null | undefined>) => {
  const s = ids.filter(Boolean).join(" ").trim();
  return s || undefined;
};
