import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { Button, Dialog, Tooltip } from "@lib/react";
import { AnimatePresence, motion } from "motion/react";
import { BLANK_THRESHOLD, useStore, type WorkPage } from "../store";
import type { Source } from "../types";
import { formatCount, plural } from "../format";
import { IconBlank, IconRedo, IconRotateLeft, IconRotateRight, IconTrash, IconUndo, IconWarning } from "./icons";

const THUMB_W = 220;
const DRAG_TYPE = "application/x-docpack-pages";
const SOURCE_TONES = ["blue", "pink", "orange", "purple", "teal", "green", "yellow", "red"] as const;

export function toneFor(order: string[], src: string) {
  return SOURCE_TONES[Math.max(0, order.indexOf(src)) % SOURCE_TONES.length]!;
}

/** "A4", "Letter", "Legal" or "210 × 297 mm", for the page as it will display. */
function sizeLabel(src: Source, index: number, rotate: number): string {
  const p = src.pages[index];
  if (!p) return "";
  if (src.kind === "image") return `${p.w} × ${p.h} px`;
  const turned = (p.rotate + rotate) % 180 !== 0;
  const [w, h] = turned ? [p.h, p.w] : [p.w, p.h];
  const near = (a: number, b: number) => Math.abs(a - b) < 4;
  const named = ([["A4", 595, 842], ["Letter", 612, 792], ["Legal", 612, 1008], ["A3", 842, 1191], ["A5", 420, 595]] as const).find(
    ([, a, b]) => (near(w, a) && near(h, b)) || (near(w, b) && near(h, a)),
  );
  const orient = w > h ? " landscape" : "";
  if (named) return named[0] + orient;
  return `${Math.round((w / 72) * 25.4)} × ${Math.round((h / 72) * 25.4)} mm`;
}

function Thumb({ src, index, rotate, label }: { src: string; index: number; rotate: number; label: string }) {
  const s = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    s.thumb(src, index, THUMB_W).then(
      (t) => alive && setUrl(t.url),
      (e: unknown) => alive && setErr(e instanceof Error ? e.message : "Couldn't draw this page."),
    );
    return () => {
      alive = false;
    };
  }, [visible, src, index, s]);

  return (
    <div ref={ref} className="dp-thumb" data-loading={!url && !err ? "" : undefined}>
      {url && (
        <motion.img
          src={url}
          alt={label}
          draggable={false}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, rotate }}
          transition={{ opacity: { duration: 0.25 }, rotate: { type: "spring", stiffness: 260, damping: 24 } }}
          className="dp-thumb__img"
          data-turned={rotate % 180 !== 0 || undefined}
        />
      )}
      {err && (
        <span className="dp-thumb__err">
          <IconWarning size={16} /> {err}
        </span>
      )}
    </div>
  );
}

interface CardProps {
  page: WorkPage;
  pos: number;
  source: Source;
  tone: string;
  selected: boolean;
  focused: boolean;
  isBlank: boolean;
  dropSide: "before" | "after" | null;
  dragging: boolean;
  animate: boolean;
  onView: (index: number) => void;
  onPointerSelect: (key: string, how: "only" | "toggle" | "range") => void;
  onDragStart: (e: DragEvent, key: string) => void;
  onDragOver: (e: DragEvent, pos: number) => void;
  onFocus: (pos: number) => void;
}

const PageCard = memo(function PageCard(p: CardProps) {
  const s = useStore();
  const { page, source } = p;
  const label = `Page ${p.pos + 1}: ${source.name}, page ${page.index + 1}`;
  return (
    <motion.div
      layout={p.animate ? "position" : false}
      initial={p.animate ? { opacity: 0, scale: 0.92 } : false}
      animate={{ opacity: p.dragging ? 0.4 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.16 } }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className="dp-page"
      data-selected={p.selected || undefined}
      data-tone={p.tone}
      data-drop={p.dropSide ?? undefined}
      role="option"
      aria-selected={p.selected}
      aria-label={label + (page.rotate ? `, turned ${page.rotate}°` : "") + (p.isBlank ? ", looks blank" : "")}
      tabIndex={p.focused ? 0 : -1}
      id={`dp-page-${page.key}`}
      draggable
      onDragStart={(e) => p.onDragStart(e as unknown as DragEvent, page.key)}
      onDragOver={(e) => p.onDragOver(e as unknown as DragEvent, p.pos)}
      onFocus={() => p.onFocus(p.pos)}
      onDoubleClick={(e) => { if (!(e.target as Element).closest("button")) p.onView(p.pos); }}
      onClick={(e) => p.onPointerSelect(page.key, e.shiftKey ? "range" : e.ctrlKey || e.metaKey ? "toggle" : "only")}
    >
      <span className="dp-page__num dp-num" aria-hidden="true">
        {p.pos + 1}
      </span>
      <Thumb src={page.src} index={page.index} rotate={page.rotate} label={label} />
      <div className="dp-page__meta" aria-hidden="true">
        <span className="dp-page__src" title={source.name}>
          {source.name}
        </span>
        <span className="dp-page__size">
          p{page.index + 1} · {sizeLabel(source, page.index, page.rotate)}
        </span>
      </div>
      {p.isBlank && (
        <span className="dp-page__flag" aria-hidden="true">
          <IconBlank size={13} /> Blank?
        </span>
      )}
      <div className="dp-page__tools" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dp-iconbtn" aria-label={`Turn ${label} left`} title="Turn left (Shift+R)" onClick={() => s.rotate([page.key], -90)}>
          <IconRotateLeft size={15} />
        </button>
        <button type="button" className="dp-iconbtn" aria-label={`Turn ${label} right`} title="Turn right (R)" onClick={() => s.rotate([page.key], 90)}>
          <IconRotateRight size={15} />
        </button>
        <button type="button" className="dp-iconbtn" data-danger aria-label={`Remove ${label}`} title="Remove (Delete)" onClick={() => s.removePages([page.key])}>
          <IconTrash size={15} />
        </button>
      </div>
    </motion.div>
  );
});

export function PageGrid() {
  const s = useStore();
  const { pages, selection } = s;
  const [view, setView] = useState<number | null>(null);
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState(false);
  const current = view === null ? undefined : pages[view];
  useEffect(() => {
    if (!current) return;
    let alive = true;
    let url = "";
    setFailed(false);
    setPreview("");
    s.api.thumb(current.src, current.index, 1600).then(t => {
      if (!alive) URL.revokeObjectURL(t.url);
      else { url = t.url; setPreview(url); }
    }, () => { if (alive) setFailed(true); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [current, s.api]);
  useEffect(() => {
    if (view === null) return;
    function navigate(e: globalThis.KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const delta = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
      if (!delta) return;
      e.preventDefault();
      e.stopPropagation();
      setView(i => Math.max(0, Math.min(pages.length-1, (i ?? 0)+delta)));
    }
    window.addEventListener("keydown", navigate, true);
    return () => window.removeEventListener("keydown", navigate, true);
  }, [view, pages.length]);
  const [focus, setFocus] = useState(0);
  const [drop, setDrop] = useState<{ pos: number; side: "before" | "after" } | null>(null);
  const [dragKeys, setDragKeys] = useState<string[] | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const animate = pages.length <= 300; // spring layout on very large documents costs more than it's worth
  const selected = useMemo(() => pages.filter((p) => selection.has(p.key)).map((p) => p.key), [pages, selection]);
  const target = selected.length ? selected : pages[focus] ? [pages[focus]!.key] : [];

  useEffect(() => {
    if (focus >= pages.length) setFocus(Math.max(0, pages.length - 1));
  }, [focus, pages.length]);

  const focusPos = useCallback(
    (pos: number) => {
      const p = pages[Math.max(0, Math.min(pages.length - 1, pos))];
      if (!p) return;
      setFocus(pages.indexOf(p));
      document.getElementById(`dp-page-${p.key}`)?.focus();
    },
    [pages],
  );

  const cols = () => {
    const el = gridRef.current;
    if (!el) return 1;
    return Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").length);
  };

  const onKey = (e: KeyboardEvent) => {
    const cur = pages[focus];
    if (!cur || view !== null) return;
    if (e.key === "Enter" && !(e.target as Element).closest("button")) {
      e.preventDefault();
      setView(focus);
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols(), ArrowDown: cols() }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      if (e.altKey) {
        const keys = target;
        const first = pages.findIndex((p) => keys.includes(p.key));
        const to = step > 0 ? first + keys.length + step : first + step;
        s.movePages(keys, Math.max(0, Math.min(pages.length, to)));
        requestAnimationFrame(() => document.getElementById(`dp-page-${cur.key}`)?.focus());
        return;
      }
      const next = Math.max(0, Math.min(pages.length - 1, focus + step));
      focusPos(next);
      if (e.shiftKey) s.select(pages[next]!.key, "range");
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      s.select(cur.key, "toggle");
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      focusPos(e.key === "Home" ? 0 : pages.length - 1);
    } else if (e.key.toLowerCase() === "r" && !mod) {
      e.preventDefault();
      s.rotate(target, e.shiftKey ? -90 : 90);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      s.removePages(target);
    } else if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      s.selectAll();
    } else if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) s.redo();
      else s.undo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      s.redo();
    } else if (e.key === "Escape") {
      s.clearSelection();
    }
  };

  const onDragStart = useCallback(
    (e: DragEvent, key: string) => {
      const keys = selection.has(key) ? pages.filter((p) => selection.has(p.key)).map((p) => p.key) : [key];
      setDragKeys(keys);
      e.dataTransfer.setData(DRAG_TYPE, keys.join(","));
      e.dataTransfer.effectAllowed = "move";
    },
    [pages, selection],
  );

  const onDragOver = useCallback((e: DragEvent, pos: number) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const side = e.clientX < r.left + r.width / 2 ? "before" : "after";
    setDrop((d) => (d && d.pos === pos && d.side === side ? d : { pos, side }));
  }, []);

  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragKeys && drop) s.movePages(dragKeys, drop.side === "before" ? drop.pos : drop.pos + 1);
    setDrop(null);
    setDragKeys(null);
  };

  const blankSet = new Set(s.blankKeys);

  return (
    <section className="dp-card lk-glass dp-pages" aria-labelledby="dp-pages-h">
      <Dialog open={!!current} onOpenChange={open => {if (!open) setView(null);}}
        title={current ? "Page " + ((view ?? 0)+1) + " of " + pages.length : "Page preview"}
        description={current ? s.sources[current.src]?.name : undefined} width={1060}
        footer={<>
          <Button disabled={!view} onClick={() => setView(i => Math.max(0,(i ?? 0)-1))}>Previous</Button>
          <Button disabled={view === null || view >= pages.length-1} onClick={() => setView(i => Math.min(pages.length-1,(i ?? 0)+1))}>Next</Button>
          <Button variant="filled" onClick={() => setView(null)}>Close</Button>
        </>}>
        <div style={{height:"65vh",display:"grid",placeItems:"center",background:"rgba(120,120,120,.1)"}}>
          {current && preview ? <img alt={"Page " + ((view ?? 0)+1)} src={preview}
            style={{objectFit:"contain",width:current.rotate%180?"min(65vh,75vw)":"100%",height:current.rotate%180?"min(65vh,75vw)":"65vh",transform:"rotate("+current.rotate+"deg)"}}/>
            : failed ? "Couldn't load this page." : "Loading page…"}
        </div>
      </Dialog>
      <div className="dp-pages__bar">
        <h2 id="dp-pages-h" className="dp-card__title">
          {plural(pages.length, "page")} <span className="dp-muted">· drag to reorder</span>
        </h2>
        <div className="dp-pages__tools" role="toolbar" aria-label="Page tools">
          <AnimatePresence initial={false}>
            {selected.length > 0 && (
              <motion.span key="sel" className="dp-selcount" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }}>
                {formatCount(selected.length)} selected
              </motion.span>
            )}
          </AnimatePresence>
          <Tooltip label="Turn left (Shift+R)">
            <span>
              <Button size="sm" variant="tinted" tone="gray" magnetic={false} aria-label="Turn selected left" disabled={!target.length} onClick={() => s.rotate(target, -90)}>
                <IconRotateLeft size={16} />
              </Button>
            </span>
          </Tooltip>
          <Tooltip label="Turn right (R)">
            <span>
              <Button size="sm" variant="tinted" tone="gray" magnetic={false} aria-label="Turn selected right" disabled={!target.length} onClick={() => s.rotate(target, 90)}>
                <IconRotateRight size={16} />
              </Button>
            </span>
          </Tooltip>
          <Tooltip label="Remove (Delete)">
            <span>
              <Button size="sm" variant="tinted" tone="red" magnetic={false} aria-label="Remove selected pages" disabled={!selected.length} onClick={() => s.removePages(selected)}>
                <IconTrash size={16} />
              </Button>
            </span>
          </Tooltip>
          <span className="dp-divider" aria-hidden="true" />
          <Tooltip label="Undo (Ctrl+Z)">
            <span>
              <Button size="sm" variant="plain" magnetic={false} aria-label="Undo" disabled={!s.canUndo} onClick={s.undo}>
                <IconUndo size={16} />
              </Button>
            </span>
          </Tooltip>
          <Tooltip label="Redo (Ctrl+Y)">
            <span>
              <Button size="sm" variant="plain" magnetic={false} aria-label="Redo" disabled={!s.canRedo} onClick={s.redo}>
                <IconRedo size={16} />
              </Button>
            </span>
          </Tooltip>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {s.blankKeys.length > 0 && (
          <motion.div className="dp-blankbar" role="status" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <IconBlank size={16} />
            <span>
              {plural(s.blankKeys.length, "page looks", "pages look")} blank, like the backs of double-sided scans.
            </span>
            <Button size="sm" variant="plain" magnetic={false} onClick={() => s.blankKeys.forEach((k, i) => s.select(k, i === 0 ? "only" : "toggle"))}>
              Select them
            </Button>
            <Button size="sm" variant="tinted" tone="red" magnetic={false} onClick={() => s.removePages(s.blankKeys)}>
              Remove {plural(s.blankKeys.length, "blank page")}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        ref={gridRef}
        className="dp-grid"
        role="listbox"
        aria-multiselectable="true"
        aria-label="Pages in export order"
        onKeyDown={onKey}
        onDragOver={(e) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault()}
        onDrop={onDrop}
        onDragEnd={() => {
          setDrop(null);
          setDragKeys(null);
        }}
      >
        <AnimatePresence initial={false}>
          {pages.map((p, pos) => {
            const src = s.sources[p.src];
            if (!src) return null;
            return (
              <PageCard
                key={p.key}
                page={p}
                pos={pos}
                source={src}
                tone={toneFor(s.sourceOrder, p.src)}
                selected={selection.has(p.key)}
                focused={pos === focus}
                isBlank={blankSet.has(p.key) || (s.blank[`${p.src}:${p.index}`] ?? 0) >= BLANK_THRESHOLD}
                dropSide={drop && drop.pos === pos ? drop.side : null}
                dragging={!!dragKeys?.includes(p.key)}
                animate={animate}
                onView={setView}
                onPointerSelect={s.select}
                onDragStart={onDragStart}
                onDragOver={onDragOver}
                onFocus={setFocus}
              />
            );
          })}
        </AnimatePresence>
      </div>
      <p className="dp-hint">
        Double-click or press Enter to view · <kbd>R</kbd> turn · <kbd>Del</kbd> remove · <kbd>Alt</kbd>+<kbd>←</kbd>/<kbd>→</kbd> move · <kbd>Shift</kbd>/<kbd>Ctrl</kbd>+click to select several · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo
      </p>
    </section>
  );
}
