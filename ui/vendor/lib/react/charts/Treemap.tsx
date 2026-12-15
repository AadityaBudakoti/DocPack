import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs, type Tone } from "@aadi-ui/core";
import { useReducedMotion } from "../provider";
import { useControllableState } from "../hooks";
import { cx } from "../utils";
import { useWidth } from "./scale";
import "./charts.css";

export interface TreemapNode {
  /** Stable identity among its siblings, used in `path` and `selected`. Default: the label. */
  id?: string;
  /** Name shown on the tile, in the breadcrumb and read by screen readers. */
  label: string;
  /** Size of a leaf. Ignored when the node has children (its size is their sum). Negative and NaN count as 0. */
  value?: number | null;
  /** Child nodes. A node with children is a folder: it can be opened. */
  children?: TreemapNode[];
  /** Id of one of `categories`; picks the colour and groups the legend. Folders without one take their largest category. */
  category?: string;
  /** Colour for this node, overriding its category. */
  tone?: Tone;
  /** Number of items inside (files in a folder, say), when the data is cut short and children don't list them all. */
  count?: number;
}

export interface TreemapCategory {
  /** Matches `TreemapNode.category`. */
  id: string;
  /** Legend name, e.g. "Videos". */
  label: string;
  /** Tile colour for the category. */
  tone: Tone;
}

export interface TreemapProps {
  /** The root node. Its children fill the map. */
  data: TreemapNode;
  /** Required: names the map for screen readers and captions the data table. */
  title: string;
  /** Colour groups for the legend and tiles (file types, say). Nodes with no category are gray. */
  categories?: TreemapCategory[];
  /** Full value text (tiles, details, screen readers). Default: the number in `locale`. */
  formatValue?: (v: number) => string;
  /** Unit spoken after values, e.g. "bytes", when `formatValue` doesn't add one. */
  unit?: string;
  /** Locale for counts and percentages. Default: the browser's. */
  locale?: string;
  /** Map height in px. Default 360. */
  height?: number;
  /** Levels drawn at once: 1 = only the open folder's children, 2 = their children inside them too. Default 2. */
  depth?: 1 | 2;
  /** Tiles narrower or shorter than this (px) are gathered into one "smaller items" tile. Default 22. */
  minTileSize?: number;
  /** Open folder as ids from the root (the root itself is not included); `[]` is the root. Controlled. */
  path?: string[];
  /** Folder open at first when uncontrolled. Default `[]`. */
  defaultPath?: string[];
  /** Called with the new path when a folder is opened or the breadcrumb goes up. */
  onPathChange?: (path: string[]) => void;
  /** Selected tile as ids from the root, or null. Controlled. */
  selected?: string[] | null;
  /** Selected tile at first when uncontrolled. */
  defaultSelected?: string[] | null;
  /** Called when a tile is picked (click, tap, arrow keys) or the selection is cleared. */
  onSelectedChange?: (path: string[] | null) => void;
  /** Extra content beside the details of the selected (or hovered) tile: actions such as "Show in folder". */
  renderDetail?: (node: TreemapNode, path: string[]) => ReactNode;
  /** Name of the gathered tile. Default "N smaller items". */
  smallerLabel?: (count: number) => string;
  /** Text when there is nothing to draw. Default "Nothing to show". */
  emptyLabel?: ReactNode;
  /** Show the legend when `categories` is set. Default true. */
  legend?: boolean;
  /** Extra class on the root element. */
  className?: string;
  /** Inline styles for the root element. */
  style?: CSSProperties;
}

type N = {
  key: string;
  label: string;
  size: number;
  node: TreemapNode;
  kids: N[] | null;
  tone: Tone;
  cats: Map<string, number>;
  count: number;
  parent: N | null;
};
type Rect = { x: number; y: number; w: number; h: number };
type Tile = Rect & { n: N; rest?: { count: number; size: number }; key: string; sub?: Tile[]; inner?: N; chain?: string };
type Zoom = { dir: "in" | "out" | "none"; r: Rect | null; W: number; H: number; reduced: boolean };

const REST = "__rest";
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Normalise the tree once: sizes, unique keys, category totals and dominant colours. */
function build(node: TreemapNode, key: string, parent: N | null, catTone: Map<string, Tone>): N {
  const n: N = { key, label: node.label, size: 0, node, kids: null, tone: "gray", cats: new Map(), count: 0, parent };
  if (node.children && node.children.length) {
    const seen = new Set<string>();
    n.kids = node.children.map((c, i) => {
      let k = c.id ?? c.label ?? `${i}`;
      if (seen.has(k) || k === REST) k = `${k}#${i}`;
      seen.add(k);
      return build(c, k, n, catTone);
    });
    for (const k of n.kids) {
      n.size += k.size;
      n.count += k.kids ? k.count : 1;
      for (const [c, v] of k.cats) n.cats.set(c, (n.cats.get(c) ?? 0) + v);
    }
    if (node.count != null) n.count = node.count;
  } else {
    n.size = num(node.value);
    n.count = node.count ?? 1;
    if (node.category && n.size > 0) n.cats.set(node.category, n.size);
  }
  let tone = node.tone ?? (node.category ? catTone.get(node.category) : undefined);
  if (!tone) {
    let best = "";
    let max = 0;
    for (const [c, v] of n.cats) if (v > max) (max = v), (best = c);
    tone = catTone.get(best) ?? "gray";
  }
  n.tone = tone;
  return n;
}

/** Squarified layout (Bruls, Huizing & van Wijk): keeps tiles close to square. Values sorted largest first. */
export function squarify(values: number[], rect: Rect): Rect[] {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return values.map(() => ({ x: rect.x, y: rect.y, w: 0, h: 0 }));
  const scale = (rect.w * rect.h) / total;
  const areas = values.map((v) => v * scale);
  const out: Rect[] = [];
  let { x, y, w, h } = rect;
  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    let hi = 0;
    let lo = Infinity;
    for (const a of row) (hi = Math.max(hi, a)), (lo = Math.min(lo, a));
    return Math.max((side * side * hi) / (s * s), (s * s) / (side * side * lo));
  };
  const place = (row: number[]) => {
    const s = row.reduce((a, b) => a + b, 0);
    if (w >= h) {
      const cw = h > 0 ? s / h : 0;
      let cy = y;
      for (const a of row) {
        const rh = cw > 0 ? a / cw : 0;
        out.push({ x, y: cy, w: cw, h: rh });
        cy += rh;
      }
      x += cw;
      w -= cw;
    } else {
      const rh = w > 0 ? s / w : 0;
      let cx = x;
      for (const a of row) {
        const rw = rh > 0 ? a / rh : 0;
        out.push({ x: cx, y, w: rw, h: rh });
        cx += rw;
      }
      y += rh;
      h -= rh;
    }
  };
  let row: number[] = [];
  for (let i = 0; i < areas.length; ) {
    const a = areas[i]!;
    const side = Math.min(w, h);
    if (!row.length || worst([...row, a], side) <= worst(row, side)) {
      row.push(a);
      i++;
    } else {
      place(row);
      row = [];
    }
  }
  if (row.length) place(row);
  return out;
}

/** Lay out a folder's children in `rect`, gathering tiles too small to read into one. */
function tilesFor(parent: N, rect: Rect, min: number): Tile[] {
  const kids = (parent.kids ?? []).filter((k) => k.size > 0).sort((a, b) => b.size - a.size);
  const total = kids.reduce((s, k) => s + k.size, 0);
  if (!total || rect.w < 2 || rect.h < 2) return [];
  const area = rect.w * rect.h;
  // Anything whose square would be smaller than min × min joins the "smaller items" tile (when 2+ do).
  let cut = kids.findIndex((k) => (k.size / total) * area < min * min);
  if (cut < 0 || kids.length - cut < 2) cut = kids.length;
  const shown = kids.slice(0, cut);
  const rest = kids.slice(cut);
  const restSize = rest.reduce((s, k) => s + k.size, 0);
  const vals = shown.map((k) => k.size);
  if (rest.length) vals.push(restSize);
  // The rest tile is always last, so it lands in the far corner.
  const rects = squarify(vals, rect);
  const tiles: Tile[] = shown.map((n, i) => ({ ...rects[i]!, n, key: n.key }));
  if (rest.length) tiles.push({ ...rects[rects.length - 1]!, n: parent, key: REST, rest: { count: rest.length, size: restSize } });
  return tiles;
}

const HEAD = 20;

/**
 * Zoomable treemap: each tile's area is its size. Folders open in place with a zoom, a
 * breadcrumb leads back out, and with `depth={2}` each folder shows its own contents inside.
 * Colours come from categories (file types, say); the legend picks one out.
 */
export function Treemap({
  data,
  title,
  categories,
  formatValue: formatProp,
  unit,
  locale,
  height = 360,
  depth = 2,
  minTileSize = 22,
  path: pathProp,
  defaultPath = [],
  onPathChange,
  selected: selectedProp,
  defaultSelected = null,
  onSelectedChange,
  renderDetail,
  smallerLabel = (n) => `${n.toLocaleString(locale)} smaller items`,
  emptyLabel = "Nothing to show",
  legend = true,
  className,
  style,
}: TreemapProps) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const W = useWidth(stageRef, 600);
  const H = Math.max(80, height);
  const formatValue = useMemo(() => formatProp ?? ((v: number) => v.toLocaleString(locale)), [formatProp, locale]);
  const withUnit = (v: number) => `${formatValue(v)}${unit ? ` ${unit}` : ""}`;
  const pct = (part: number, whole: number) => {
    if (whole <= 0) return "0%";
    const s = part / whole;
    return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: s > 0 && s < 0.01 ? 1 : 0 }).format(s);
  };
  const catTone = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c.tone])), [categories]);
  const catLabel = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c.label])), [categories]);
  const root = useMemo(() => build(data, "", null, catTone), [data, catTone]);

  const [rawPath, setPath] = useControllableState<string[]>(pathProp, defaultPath, onPathChange, "Treemap");
  const [rawSel, setSel] = useControllableState<string[] | null>(selectedProp, defaultSelected, onSelectedChange, "Treemap");

  // Follow the path as far as it still exists in the data; stop at anything that isn't a folder.
  const trail = useMemo(() => {
    const out: N[] = [root];
    for (const k of rawPath) {
      const next = out[out.length - 1]!.kids?.find((c) => c.key === k);
      if (!next || !next.kids) break;
      out.push(next);
    }
    return out;
  }, [root, rawPath]);
  const view = trail[trail.length - 1]!;
  const viewPath = trail.slice(1).map((n) => n.key);
  const viewKey = viewPath.join("\u0000");

  const find = (p: string[] | null): N | null => {
    if (!p) return null;
    let n: N | undefined = root;
    for (const k of p) {
      n = n?.kids?.find((c) => c.key === k);
      if (!n) return null;
    }
    return n ?? null;
  };
  const keysOf = (n: N): string[] => {
    const out: string[] = [];
    for (let at: N | null = n; at && at.parent; at = at.parent) out.unshift(at.key);
    return out;
  };

  // Layout of the open folder, mirrored for right-to-left pages.
  const [rtl, setRtl] = useState(false);
  useEffect(() => {
    // Cheap enough to re-check after each render; `dir` can change above us at any time.
    const el = stageRef.current;
    const now = !!el && getComputedStyle(el).direction === "rtl";
    if (now !== rtl) setRtl(now);
  });
  const tiles = useMemo(() => {
    const t = tilesFor(view, { x: 0, y: 0, w: W, h: H }, minTileSize);
    for (const tile of t) {
      if (depth >= 2 && !tile.rest && tile.n.kids && tile.w >= 72 && tile.h >= 54) {
        // A folder holding just one folder ("Users › you") shows the inner one's contents.
        let inner = tile.n;
        const names = [inner.label];
        for (;;) {
          const live = (inner.kids ?? []).filter((k) => k.size > 0);
          if (live.length !== 1 || !live[0]!.kids) break;
          inner = live[0]!;
          names.push(inner.label);
        }
        tile.inner = inner;
        tile.chain = names.join(" › ");
        tile.sub = tilesFor(inner, { x: 3, y: HEAD, w: tile.w - 6, h: tile.h - HEAD - 3 }, Math.max(12, minTileSize * 0.75));
      }
    }
    if (rtl) for (const tile of t) {
      tile.x = W - tile.x - tile.w;
      for (const s of tile.sub ?? []) s.x = tile.w - s.x - s.w;
    }
    return t;
  }, [view, W, H, minTileSize, depth, rtl]);

  // Selection and hover. The details strip shows hover first, then the selection, then the open folder.
  const selNode = find(rawSel);
  const selKey = rawSel ? rawSel.join("\u0000") : null;
  const [hover, setHover] = useState<{ n: N; rest?: Tile["rest"] } | null>(null);
  const [restSel, setRestSel] = useState<{ parent: string; info: NonNullable<Tile["rest"]> } | null>(null);
  const [catPinned, setCatPinned] = useState<string | null>(null);
  const [catHover, setCatHover] = useState<string | null>(null);
  const catFocus = catHover ?? catPinned;
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [zoom, setZoom] = useState<Zoom>({ dir: "none", r: null, W, H, reduced });
  const pendingFocus = useRef<string | null>(null);
  const tileRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    setHover(null);
    setRestSel(null);
  }, [viewKey]);

  const select = (n: N | null) => {
    setRestSel(null);
    setSel(n ? keysOf(n) : null);
  };

  const rectIn = (list: Tile[], key: string) => list.find((t) => t.key === key) ?? null;

  const open = (n: N) => {
    if (!n.kids || n === view) return;
    const p = keysOf(n);
    // Zooming from the tile (or the sub-tile's parent tile) the folder sits in.
    const top = rectIn(tiles, p[viewPath.length] ?? "");
    let r: Rect | null = top;
    if (top && p.length > viewPath.length + 1) {
      const sub = top.sub?.find((s) => s.n === n);
      r = sub ? { x: top.x + sub.x, y: top.y + sub.y, w: sub.w, h: sub.h } : top;
    }
    setZoom({ dir: "in", r, W, H, reduced });
    if (stageRef.current?.contains(document.activeElement)) pendingFocus.current = "__first";
    setPath(p);
    setAnnounce(`Opened ${n.label}. ${n.kids.filter((k) => k.size > 0).length.toLocaleString(locale)} items, ${withUnit(n.size)}.`);
  };

  const goTo = (depthIndex: number) => {
    if (depthIndex >= trail.length - 1) return;
    const target = trail[depthIndex]!;
    const child = trail[depthIndex + 1]!;
    // Where the folder we're leaving sits in the parent's layout: we shrink back into it.
    const t = tilesFor(target, { x: 0, y: 0, w: W, h: H }, minTileSize);
    const hit = t.find((x) => x.key === child.key) ?? null;
    const r = hit && rtl ? { ...hit, x: W - hit.x - hit.w } : hit;
    setZoom({ dir: "out", r, W, H, reduced });
    if (stageRef.current?.contains(document.activeElement)) pendingFocus.current = child.key;
    setPath(trail.slice(1, depthIndex + 1).map((n) => n.key));
    setAnnounce(`Back to ${target.label}. ${withUnit(target.size)}.`);
  };
  const up = () => goTo(trail.length - 2);

  // Keyboard focus: one tile in the tab order (roving), arrows move by position.
  const focusable = tiles;
  const fKey = focusable.some((t) => t.key === focusKey) ? focusKey : (focusable[0]?.key ?? null);
  useEffect(() => {
    const want = pendingFocus.current;
    if (!want) return;
    pendingFocus.current = null;
    const key = want === "__first" ? tiles[0]?.key : want;
    if (!key) return;
    setFocusKey(key);
    requestAnimationFrame(() => tileRefs.current.get(key)?.focus({ preventScroll: true }));
  }, [viewKey, tiles]);

  const pick = (t: Tile) => {
    if (t.rest) {
      setSel(null);
      setRestSel({ parent: t.n.key, info: t.rest });
    } else select(t.n);
  };

  const move = (from: Tile, dir: "left" | "right" | "up" | "down") => {
    const cx = from.x + from.w / 2;
    const cy = from.y + from.h / 2;
    let best: Tile | null = null;
    let score = Infinity;
    for (const t of focusable) {
      if (t === from) continue;
      const dx = t.x + t.w / 2 - cx;
      const dy = t.y + t.h / 2 - cy;
      const along = dir === "left" ? -dx : dir === "right" ? dx : dir === "up" ? -dy : dy;
      if (along <= 1) continue;
      const across = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
      const s = along + across * 2;
      if (s < score) (score = s), (best = t);
    }
    return best;
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>, t: Tile) => {
    let next: Tile | null = null;
    const k = e.key;
    if (k === "ArrowLeft") next = move(t, "left");
    else if (k === "ArrowRight") next = move(t, "right");
    else if (k === "ArrowUp" && e.altKey) {
      e.preventDefault();
      up();
      return;
    } else if (k === "ArrowUp") next = move(t, "up");
    else if (k === "ArrowDown") next = move(t, "down");
    else if (k === "Home") next = focusable[0] ?? null;
    else if (k === "End") next = focusable[focusable.length - 1] ?? null;
    else if (k === "Enter") {
      e.preventDefault();
      if (!t.rest && t.n.kids) open(t.n);
      else pick(t);
      return;
    } else if (k === " ") {
      e.preventDefault();
      pick(t);
      return;
    } else if (k === "Backspace") {
      e.preventDefault();
      up();
      return;
    } else if (k === "Escape") {
      if (rawSel || restSel) {
        e.preventDefault();
        select(null);
      } else if (trail.length > 1) {
        e.preventDefault();
        up();
      }
      return;
    } else return;
    e.preventDefault();
    if (next) {
      setFocusKey(next.key);
      pick(next);
      tileRefs.current.get(next.key)?.focus({ preventScroll: true });
    }
  };

  // Legend totals for the open folder.
  const legendItems = useMemo(() => {
    if (!categories?.length) return [];
    const known = categories.map((c) => ({ ...c, size: view.cats.get(c.id) ?? 0 }));
    const tagged = known.reduce((s, c) => s + c.size, 0);
    const other = Math.max(0, view.size - tagged);
    const list = known.filter((c) => c.size > 0).sort((a, b) => b.size - a.size);
    if (other > view.size * 0.001) list.push({ id: "__none", label: "Other", tone: "gray", size: other });
    return list;
  }, [categories, view]);

  const dimmed = (n: N, rest?: boolean) => {
    if (!catFocus) return false;
    if (rest) return true;
    if (catFocus === "__none") return n.tone !== "gray";
    return !n.cats.has(catFocus) && n.node.category !== catFocus;
  };

  // What the details strip describes.
  const shown = hover ?? (restSel ? { n: view, rest: restSel.info } : selNode ? { n: selNode } : null);
  // Name and size first, exactly as drawn on the tile, so speech and sight match.
  const describe = (n: N, rest?: Tile["rest"], shownName?: string) => {
    if (rest) return `${smallerLabel(rest.count)}, ${withUnit(rest.size)}, ${pct(rest.size, view.size)}`;
    const kind = n.kids ? `folder, ${n.count.toLocaleString(locale)} items` : n.node.category ? (catLabel.get(n.node.category) ?? "") : "";
    return [shownName ?? n.label, withUnit(n.size), kind, pct(n.size, n.parent?.size ?? n.size)].filter(Boolean).join(", ");
  };

  const spring = { type: "spring" as const, ...springs.glide };
  const zoomT = reduced ? { duration: 0.12 } : { type: "spring" as const, stiffness: 260, damping: 32, mass: 0.9 };
  const fill = (r: Rect | null, z: Zoom) =>
    r && r.w > 0 && r.h > 0 ? { x: (-r.x * z.W) / r.w, y: (-r.y * z.H) / r.h, scaleX: z.W / r.w, scaleY: z.H / r.h } : { scale: 1.06 };
  const shrink = (r: Rect | null, z: Zoom) => (r && r.w > 0 && r.h > 0 ? { x: r.x, y: r.y, scaleX: r.w / z.W, scaleY: r.h / z.H } : { scale: 0.94 });
  const variants = {
    enter: (z: Zoom) => (z.reduced || z.dir === "none" ? { opacity: 0 } : z.dir === "in" ? { ...shrink(z.r, z), opacity: 0.2 } : { ...fill(z.r, z), opacity: 0 }),
    center: { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, opacity: 1 },
    exit: (z: Zoom) => (z.reduced || z.dir === "none" ? { opacity: 0 } : z.dir === "in" ? { ...fill(z.r, z), opacity: 0 } : { ...shrink(z.r, z), opacity: 0 }),
  };
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);

  const tileLabel = (t: Tile, w: number, h: number, sub = false) => {
    if (w < 34 || h < 16) return null;
    const name = t.rest ? smallerLabel(t.rest.count) : t.n.label;
    const size = t.rest ? t.rest.size : t.n.size;
    return (
      <span className={cx("lk-treemap__text", sub && "lk-treemap__text--sub")}>
        <span className="lk-treemap__name">
          {!t.rest && t.n.kids && !t.sub && <FolderGlyph />}
          {name}
        </span>{" "}
        {h >= (sub ? 30 : 34) && w >= 50 && <span className="lk-treemap__size">{formatValue(size)}</span>}
      </span>
    );
  };

  const empty = view.size <= 0 || tiles.length === 0;

  return (
    <figure className={cx("lk-treemap", className)} style={style}>
      <figcaption className="lk-sr-only">{title}</figcaption>
      <div className="lk-treemap__bar">
        <button type="button" className="lk-treemap__up lk-focusable" onClick={up} disabled={trail.length < 2} aria-label="Up one level">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <nav className="lk-treemap__crumbs" aria-label={`${title}: location`}>
          <ol>
            {trail.map((n, i) => {
              const last = i === trail.length - 1;
              const hidden = trail.length > 4 && i > 0 && i < trail.length - 2;
              if (hidden) return i === 1 ? <li key="__more" aria-hidden="true" className="lk-treemap__crumb-more">…</li> : null;
              return (
                <li key={n.key || "__root"}>
                  {last ? (
                    <span aria-current="location">{n.label}</span>
                  ) : (
                    <button type="button" className="lk-focusable" onClick={() => goTo(i)}>
                      {n.label}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        <span className="lk-treemap__total">{formatValue(view.size)}</span>
      </div>

      <div
        ref={stageRef}
        className="lk-treemap__stage"
        style={{ height: H }}
        role="group"
        aria-roledescription="treemap"
        aria-label={`${title}, ${view.label}. Arrow keys move between tiles, Enter opens a folder, Backspace goes up.`}
        onPointerLeave={() => setHover(null)}
      >
        {empty ? (
          <div className="lk-treemap__empty">{emptyLabel}</div>
        ) : (
          <AnimatePresence initial={false} custom={zoom}>
            <motion.div
              key={viewKey || "__root"}
              className="lk-treemap__layer"
              custom={zoom}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={zoomT}
              style={{ originX: 0, originY: 0 }}
            >
              {tiles.map((t, i) => {
                const isSel = t.rest ? !!restSel : selKey === keysOf(t.n).join("\u0000");
                const folder = !t.rest && !!t.n.kids;
                return (
                  <motion.div
                    key={t.key}
                    className={cx("lk-treemap__tile", t.sub && "lk-treemap__tile--frame", t.rest && "lk-treemap__tile--rest", folder && "lk-treemap__tile--folder")}
                    data-tone={t.rest ? "gray" : t.n.tone}
                    data-selected={isSel || undefined}
                    data-dim={dimmed(t.n, !!t.rest) || undefined}
                    style={{ width: t.w, height: t.h }}
                    initial={first.current && !reduced ? { x: t.x, y: t.y, opacity: 0, scale: 0.96 } : { x: t.x, y: t.y, opacity: 0 }}
                    animate={{ x: t.x, y: t.y, opacity: 1, scale: 1 }}
                    transition={{
                      x: reduced ? { duration: 0 } : spring,
                      y: reduced ? { duration: 0 } : spring,
                      opacity: { duration: reduced ? 0 : 0.2, delay: first.current && !reduced ? Math.min(i * 0.015, 0.3) : 0 },
                      scale: reduced ? { duration: 0 } : spring,
                    }}
                    onPointerEnter={(e) => e.pointerType !== "touch" && setHover({ n: t.n, rest: t.rest })}
                    onClick={() => {
                      setFocusKey(t.key);
                      pick(t);
                    }}
                    onDoubleClick={() => folder && open(t.n)}
                  >
                    {/* The button holds only the tile's own text; nested tiles sit beside it, so its name matches what it shows. */}
                    <div
                      ref={(el) => {
                        if (el) tileRefs.current.set(t.key, el);
                        else tileRefs.current.delete(t.key);
                      }}
                      className="lk-treemap__hit"
                      role="button"
                      tabIndex={t.key === fKey ? 0 : -1}
                      aria-label={describe(t.n, t.rest, t.chain)}
                      aria-pressed={isSel}
                      aria-description={folder ? "Enter opens it" : undefined}
                      onFocus={() => setFocusKey(t.key)}
                      onKeyDown={(e) => onKey(e, t)}
                    >
                      {t.sub ? (
                        <span className="lk-treemap__head">
                          <span className="lk-treemap__name">{t.chain ?? t.n.label}</span>{" "}
                          {t.w >= 120 && <span className="lk-treemap__size">{formatValue(t.n.size)}</span>}
                        </span>
                      ) : (
                        tileLabel(t, t.w, t.h)
                      )}
                    </div>
                    {t.sub &&
                        t.sub.map((s) => {
                          const inner = t.inner ?? t.n;
                          const sf = !s.rest && !!s.n.kids;
                          const sSel = !s.rest && selKey === keysOf(s.n).join("\u0000");
                          return (
                            <span
                              key={s.key}
                              aria-hidden="true"
                              className={cx("lk-treemap__sub", s.rest && "lk-treemap__tile--rest", sf && "lk-treemap__tile--folder")}
                              data-tone={s.rest ? "gray" : s.n.tone}
                              data-selected={sSel || undefined}
                              data-dim={dimmed(s.n, !!s.rest) || undefined}
                              style={{ left: s.x, top: s.y, width: Math.max(0, s.w - 2), height: Math.max(0, s.h - 2) }}
                              onPointerEnter={(e) => {
                                e.stopPropagation();
                                if (e.pointerType !== "touch") setHover({ n: s.rest ? inner : s.n, rest: s.rest });
                              }}
                              onPointerLeave={(e) => e.pointerType !== "touch" && setHover({ n: t.n })}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFocusKey(t.key);
                                select(s.rest ? inner : s.n);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                open(sf ? s.n : inner);
                              }}
                            >
                              {tileLabel(s, s.w - 2, s.h - 2, true)}
                            </span>
                          );
                        })}
                  </motion.div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      <div className="lk-treemap__detail" data-tone={shown ? (shown.rest ? "gray" : shown.n.tone) : undefined}>
        {shown ? (
          <>
            <i className="lk-chart__swatch" aria-hidden="true" />
            <div className="lk-treemap__detail-text">
              <b>{shown.rest ? smallerLabel(shown.rest.count) : shown.n.label}</b>
              <span>
                {[
                  shown.rest
                    ? "Too small to draw one by one"
                    : shown.n.kids
                      ? `Folder · ${shown.n.count.toLocaleString(locale)} items`
                      : shown.n.node.category
                        ? catLabel.get(shown.n.node.category)
                        : null,
                  withUnit(shown.rest ? shown.rest.size : shown.n.size),
                  shown.rest
                    ? `${pct(shown.rest.size, view.size)} of ${view.label}`
                    : shown.n.parent
                      ? `${pct(shown.n.size, shown.n.parent.size)} of ${shown.n.parent.label}`
                      : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className="lk-treemap__actions">
              {!shown.rest && shown.n.kids && shown.n !== view && (
                <button type="button" className="lk-treemap__open lk-focusable" onClick={() => open(shown.n)}>
                  Open
                </button>
              )}
              {!shown.rest && renderDetail?.(shown.n.node, keysOf(shown.n))}
            </div>
          </>
        ) : (
          <div className="lk-treemap__detail-text">
            <b>{view.label}</b>
            <span>
              {withUnit(view.size)} · {view.count.toLocaleString(locale)} items · Double-click a folder to open it
            </span>
          </div>
        )}
      </div>

      {legend && legendItems.length > 0 && (
        <ul className="lk-treemap__legend" aria-label="Colours">
          {legendItems.map((c) => (
            <li key={c.id} data-tone={c.tone}>
              <button
                type="button"
                className="lk-focusable"
                aria-pressed={catPinned === c.id}
                onClick={() => {
                  setCatHover(null);
                  setCatPinned((f) => (f === c.id ? null : c.id));
                }}
                onPointerEnter={(e) => e.pointerType !== "touch" && setCatHover(c.id)}
                onPointerLeave={() => setCatHover(null)}
              >
                <i className="lk-chart__swatch" aria-hidden="true" />
                <span>{c.label}</span>
                <b>{formatValue(c.size)}</b>
                <span className="lk-sr-only">{`, ${pct(c.size, view.size)}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="lk-sr-only" aria-live="polite">{announce}</div>
      <table className="lk-sr-only">
        <caption>{`${title}: ${view.label}`}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Size</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          {(view.kids ?? [])
            .filter((k) => k.size > 0)
            .sort((a, b) => b.size - a.size)
            .map((k) => (
              <tr key={k.key}>
                <th scope="row">{k.kids ? `${k.label} (folder)` : k.label}</th>
                <td>{withUnit(k.size)}</td>
                <td>{pct(k.size, view.size)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </figure>
  );
}

function FolderGlyph() {
  return (
    <svg className="lk-treemap__glyph" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
      <path d="M1 3.2c0-.66.54-1.2 1.2-1.2h2.3l1.2 1.3h4.1c.66 0 1.2.54 1.2 1.2v4.8c0 .66-.54 1.2-1.2 1.2H2.2C1.54 10.5 1 9.96 1 9.3z" fill="currentColor" opacity=".85" />
    </svg>
  );
}
