import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { Dialog } from "../dialog/Dialog";
import { useReducedMotion } from "../provider";
import { cx } from "../utils";
import "./command.css";

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  /** Extra words that should match (synonyms, old names). */
  keywords?: string[];
  /** Display-only shortcut hint, e.g. ["⌘", "N"]. */
  shortcut?: string[];
  icon?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  /** Commands: label, group, keywords, shortcut and what to run. */
  items: CommandItem[];
  /** Whether it is shown (controlled). */
  open: boolean;
  /** Called with the new open state; `false` when it is dismissed (close button, Escape, backdrop). */
  onOpenChange: (open: boolean) => void;
  /** Search field placeholder. Default "Type a command or search". */
  placeholder?: string;
  /** Listen for ⌘K (Mac) / Ctrl+K (others) to open. */
  hotkey?: boolean;
  /** Shown when nothing matches. */
  emptyMessage?: (query: string) => ReactNode;
  /** Extra class on the root element. */
  className?: string;
}

/** True on Apple platforms, where the modifier is ⌘ rather than Ctrl. */
export function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

interface Match {
  item: CommandItem;
  score: number;
  /** Indexes of matched characters in the label, for highlighting. */
  hits: number[];
}

/**
 * Small fuzzy matcher: every query character must appear in order. Rewards
 * consecutive runs and matches at word starts ("ns" ranks "New Sheet" high).
 */
function fuzzy(query: string, item: CommandItem): Match | null {
  const q = query.trim().toLowerCase();
  if (!q) return { item, score: 0, hits: [] };
  const tryMatch = (text: string): { score: number; hits: number[] } | null => {
    const t = text.toLowerCase();
    let ti = 0;
    let score = 0;
    let run = 0;
    const hits: number[] = [];
    for (const ch of q) {
      if (ch === " ") continue;
      const found = t.indexOf(ch, ti);
      if (found < 0) return null;
      const wordStart = found === 0 || /[\s\-_/]/.test(t[found - 1]!);
      run = found === ti ? run + 1 : 0;
      score += 1 + run * 2 + (wordStart ? 3 : 0) - Math.min(found - ti, 5) * 0.2;
      hits.push(found);
      ti = found + 1;
    }
    if (t.startsWith(q)) score += 10;
    return { score, hits };
  };
  const onLabel = tryMatch(item.label);
  if (onLabel) return { item, ...onLabel };
  for (const k of item.keywords ?? []) {
    const m = tryMatch(k);
    if (m) return { item, score: m.score - 2, hits: [] }; // keyword hits rank a bit lower
  }
  return null;
}

function Highlight({ text, hits }: { text: string; hits: number[] }) {
  if (!hits.length) return <>{text}</>;
  const set = new Set(hits);
  return (
    <>
      {Array.from(text).map((ch, i) =>
        set.has(i) ? <mark key={i}>{ch}</mark> : <span key={i}>{ch}</span>,
      )}
    </>
  );
}

export function CommandPalette({
  items,
  open,
  onOpenChange,
  placeholder = "Search commands",
  hotkey = true,
  emptyMessage = (q) => <>No results for “{q}”</>, className
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [announce, setAnnounce] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const mod = isApplePlatform() ? e.metaKey : e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault(); // Ctrl+K focuses the browser's search bar otherwise
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey, open, onOpenChange]);

  // Fresh palette each time it opens.
  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const matched = items.map((i) => fuzzy(query, i)).filter((m): m is Match => !!m);
    if (query.trim()) matched.sort((a, b) => b.score - a.score);
    return matched;
  }, [items, query]);

  // Group, preserving the ranked order of each group's best result.
  const groups = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of results) {
      const g = m.item.group ?? "";
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(m);
    }
    return Array.from(map.entries());
  }, [results]);
  const flat = useMemo(() => groups.flatMap(([, ms]) => ms), [groups]);
  const enabledIdx = flat.map((m, i) => (m.item.disabled ? -1 : i)).filter((i) => i >= 0);

  useEffect(() => {
    setActive(enabledIdx[0] ?? -1);
    // Tell screen readers how many results there are, after typing settles.
    const t = window.setTimeout(() => {
      setAnnounce(query ? (flat.length ? `${flat.length} result${flat.length === 1 ? "" : "s"}` : "No results") : "");
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, items]);

  // Keep the active option visible inside the list (never scrolls the page).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  const run = (m: Match | undefined) => {
    if (!m || m.item.disabled) return;
    onOpenChange(false);
    m.item.onSelect();
  };

  const move = (dir: 1 | -1) => {
    if (!enabledIdx.length) return;
    const pos = enabledIdx.indexOf(active);
    const next = pos < 0 ? 0 : (pos + dir + enabledIdx.length) % enabledIdx.length;
    setActive(enabledIdx[next]!);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // While an IME is composing (Chinese, Japanese, Korean…), Enter confirms the
    // composition and arrows pick candidates. Never treat those as commands.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(flat[active]);
    } else if (e.key === "Escape" && e.currentTarget.value) {
      // First Esc clears the search; second closes. (Reads the live input value, not
      // React state, so two fast presses don't both see the old text.)
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
    }
  };

  let index = -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Command palette" hideTitle width={600} className={cx("lk-cmd", className)}>
      <div className="lk-cmd__search">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          className="lk-cmd__input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && flat[active] ? optionId(active) : undefined}
          placeholder={placeholder}
          aria-label={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <kbd className="lk-cmd__esc" aria-hidden="true">esc</kbd>
      </div>
      <div ref={listRef} id={listboxId} role="listbox" aria-label="Commands" className="lk-cmd__list">
        {flat.length === 0 && query && <p className="lk-cmd__empty">{emptyMessage(query)}</p>}
        {groups.map(([group, ms]) => {
          const headingId = `${listboxId}-g-${group || "none"}`;
          return (
            <div key={group || "none"} role="group" aria-labelledby={group ? headingId : undefined} className="lk-cmd__group">
              {group && (
                <div id={headingId} className="lk-cmd__heading" role="presentation">
                  {group}
                </div>
              )}
              {ms.map((m) => {
                index++;
                const i = index;
                const isActive = i === active;
                return (
                  <motion.div
                    key={m.item.id}
                    layout={reduced ? false : "position"}
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                    id={optionId(i)}
                    role="option"
                    aria-selected={isActive}
                    aria-disabled={m.item.disabled || undefined}
                    data-index={i}
                    data-active={isActive || undefined}
                    className="lk-cmd__option"
                    // pointermove, not mouseenter: when the list scrolls under a still
                    // cursor, mouseenter would steal the keyboard selection.
                    onPointerMove={() => !m.item.disabled && i !== active && setActive(i)}
                    onClick={() => run(m)}
                  >
                    {m.item.icon && <span className="lk-cmd__icon" aria-hidden="true">{m.item.icon}</span>}
                    <span className="lk-cmd__label">
                      <Highlight text={m.item.label} hits={m.hits} />
                    </span>
                    {m.item.shortcut && (
                      <span className="lk-cmd__shortcut" aria-hidden="true">
                        {m.item.shortcut.map((k) => <kbd key={k}>{k}</kbd>)}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="lk-sr-only" aria-live="polite">{announce}</div>
    </Dialog>
  );
}

