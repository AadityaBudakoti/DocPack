import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useToast } from "@lib/react";
import type { Api, Thumb } from "./api";
import type { ExportSpec, Job, LockOption, Mode, PlanPreview, Source, SplitBy } from "./types";
import { plural } from "./format";

export interface WorkPage {
  key: string;
  src: string;
  index: number;
  rotate: number; // quarter turns added by the user, in degrees
}

export const BLANK_THRESHOLD = 0.985;

// ---- page history (undo / redo) ---------------------------------------------------------
interface PagesState {
  pages: WorkPage[];
  past: WorkPage[][];
  future: WorkPage[][];
}

type PagesAction =
  | { type: "set"; pages: WorkPage[]; record?: boolean }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset" };

function pagesReducer(s: PagesState, a: PagesAction): PagesState {
  switch (a.type) {
    case "set":
      if (a.record === false) return { ...s, pages: a.pages };
      return { pages: a.pages, past: [...s.past, s.pages].slice(-100), future: [] };
    case "undo": {
      const prev = s.past[s.past.length - 1];
      return prev ? { pages: prev, past: s.past.slice(0, -1), future: [s.pages, ...s.future] } : s;
    }
    case "redo": {
      const next = s.future[0];
      return next ? { pages: next, past: [...s.past, s.pages], future: s.future.slice(1) } : s;
    }
    case "reset":
      return { pages: [], past: [], future: [] };
  }
}

let keySeq = 0;
const newKey = () => `p${++keySeq}`;

// ---- thumbnails (bounded cache of recent pages) ------------------------
const thumbCache = new Map<string, Promise<Thumb>>();

export interface Store {
  api: Api;
  sources: Record<string, Source>;
  sourceOrder: string[];
  pages: WorkPage[];
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  selection: ReadonlySet<string>;
  select: (key: string, how: "only" | "toggle" | "range") => void;
  selectAll: () => void;
  clearSelection: () => void;

  addViaPicker: () => Promise<void>;
  addDropped: (files: File[]) => Promise<void>;
  adding: boolean;
  unlock: (src: string, password: string) => Promise<boolean>;
  includeSigned: ReadonlySet<string>;
  setSignedChoice: (src: string, include: boolean) => void;
  removeSource: (src: string) => Promise<void>;
  clearAll: () => Promise<void>;

  rotate: (keys: string[], delta: number) => void;
  removePages: (keys: string[]) => void;
  movePages: (keys: string[], toIndex: number) => void;
  blank: Record<string, number>;
  thumb: (src: string, index: number, width: number) => Promise<Thumb>;
  blankKeys: string[];

  mode: Mode;
  setMode: (m: Mode) => void;
  /** One PDF on the workbench with its pages untouched: the only case Clean up accepts. */
  cleanable: boolean;
  splitBy: SplitBy;
  setSplitBy: (s: SplitBy) => void;
  ranges: string;
  setRanges: (r: string) => void;
  perRange: boolean;
  setPerRange: (b: boolean) => void;
  every: number;
  setEvery: (n: number) => void;
  outName: string;
  setOutName: (n: string) => void;
  outDir: string | null;
  pickOutDir: () => Promise<void>;
  imagePage: "a4" | "letter" | "image";
  setImagePage: (v: "a4" | "letter" | "image") => void;
  bookmarks: boolean;
  setBookmarks: (b: boolean) => void;

  // Phase 2 "Before saving"
  marks: Record<string, number[][]>;
  setMarks: (value: Record<string, number[][]>) => void;
  target: number;
  setTarget: (kb: number) => void;
  ocr: boolean;
  setOcr: (enabled: boolean) => void;
  compress: boolean;
  setCompress: (b: boolean) => void;
  scrubInfo: boolean;
  setScrubInfo: (b: boolean) => void;
  scrubAttachments: boolean;
  setScrubAttachments: (b: boolean) => void;
  scrubScripts: boolean;
  setScrubScripts: (b: boolean) => void;
  lockOn: boolean;
  setLockOn: (b: boolean) => void;
  /** Re-use the password of the locked file(s) on the workbench (all share one pw_group). */
  lockSame: boolean;
  setLockSame: (b: boolean) => void;
  lockPw: string;
  setLockPw: (s: string) => void;
  lockPw2: string;
  setLockPw2: (s: string) => void;
  /** The single password group shared by every locked source in the grid, or null. */
  sharedLockSource: Source | null;
  lockedSources: Source[];
  lockProblem: string | null;

  /** forPreview: the lock password is replaced so it isn't sent with every keystroke. */
  buildSpec: (forPreview?: boolean) => ExportSpec;
  preview: (spec: ExportSpec) => Promise<PlanPreview>;
  job: Job | null;
  startExport: () => Promise<void>;
  cancelExport: () => Promise<void>;
  dismissJob: () => void;
  reveal: (path: string) => void;
  downloads: string;
  stopped: boolean;
  stop: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside <StoreProvider>");
  return s;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function StoreProvider({ api, children }: { api: Api; children: ReactNode }) {
  const { toast } = useToast();
  const [sources, setSources] = useState<Record<string, Source>>({});
  const [sourceOrder, setSourceOrder] = useState<string[]>([]);
  const [hist, dispatch] = useReducer(pagesReducer, { pages: [], past: [], future: [] });
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [includeSigned, setIncludeSigned] = useState<Set<string>>(new Set());
  const [blank, setBlank] = useState<Record<string, number>>({});
  const [mode, setModeRaw] = useState<Mode>("merge");
  const [splitBy, setSplitBy] = useState<SplitBy>("ranges");
  const [ranges, setRanges] = useState("");
  const [perRange, setPerRange] = useState(false);
  const [every, setEvery] = useState(5);
  const [outName, setOutName] = useState("");
  const [outDir, setOutDir] = useState<string | null>(null);
  const [imagePage, setImagePage] = useState<"a4" | "letter" | "image">("a4");
  const [bookmarks, setBookmarks] = useState(true);
  const [marks, setMarks] = useState<Record<string, number[][]>>({});
  const [target, setTarget] = useState(0);
  const [ocr, setOcr] = useState(false);
  const [compress, setCompress] = useState(true);
  const [scrubInfo, setScrubInfo] = useState(true);
  const [scrubAttachments, setScrubAttachments] = useState(false);
  const [scrubScripts, setScrubScripts] = useState(true);
  const [lockOn, setLockOn] = useState(false);
  const [lockSame, setLockSame] = useState(true);
  const [lockPw, setLockPw] = useState("");
  const [lockPw2, setLockPw2] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [downloads, setDownloads] = useState("");
  const [stopped, setStopped] = useState(false);
  const pages = hist.pages;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  useEffect(() => {
    api.state().then(
      (st) => {
        setDownloads(st.downloads);
        if (st.sources.length) receive(st.sources, true);
        if (st.job) setJob(st.job);
      },
      (e) => toast({ kind: "error", title: "Couldn't reach DocPack", description: msg(e) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usable = (s: Source) => !s.error && !s.blocked && !s.needs_password && !(s.flags.includes("signed")) && s.kind !== "unknown";

  const receive = useCallback((added: Source[], initial = false) => {
    setSources((cur) => ({ ...cur, ...Object.fromEntries(added.map((s) => [s.id, s])) }));
    setSourceOrder((cur) => [...cur, ...added.map((s) => s.id).filter((id) => !cur.includes(id))]);
    const fresh = added.filter(usable).flatMap((s) => s.pages.map((_, i) => ({ key: newKey(), src: s.id, index: i, rotate: 0 })));
    if (fresh.length) dispatch({ type: "set", pages: [...pagesRef.current, ...fresh], record: !initial });
  }, []);

  const report = useCallback(
    (res: { added: Source[]; skipped: { path: string; reason: string }[] }) => {
      receive(res.added);
      const problems = res.added.filter((s) => s.error || s.blocked);
      if (res.skipped.length) {
        toast({ kind: "warning", title: `${plural(res.skipped.length, "file")} not added`, description: res.skipped.map((s) => `${s.path.split(/[\\/]/).pop()}: ${s.reason}`).join(" ") });
      }
      if (problems.length) {
        toast({ kind: "error", title: `${plural(problems.length, "file")} can't be used`, description: problems.map((s) => `${s.name}: ${s.error ?? s.blocked}`).join(" ") });
      }
    },
    [receive, toast],
  );

  const picker = useRef<HTMLInputElement>(null);
  const addViaPicker = useCallback(async () => {
    if (!adding) picker.current?.click();
  }, [adding]);

  const addDropped = useCallback(
    async (files: File[]) => {
      setAdding(true);
      try {
        for (const file of files) {
          try {
            report(await api.upload(file));
          } catch (error) {
            toast({kind:"error", title:"Could not add " + file.name, description:msg(error)});
          }
        }
      } finally {
        setAdding(false);
      }
    },
    [api, report, toast],
  );

  const unlock = useCallback(
    async (src: string, password: string) => {
      try {
        const { source } = await api.unlock(src, password);
        setSources((cur) => ({ ...cur, [src]: source }));
        if (source.needs_password) return false;
        if (usable(source)) {
          dispatch({ type: "set", pages: [...pagesRef.current, ...source.pages.map((_, i) => ({ key: newKey(), src, index: i, rotate: 0 }))] });
        }
        return true;
      } catch (e) {
        toast({ kind: "error", title: "Couldn't unlock it", description: msg(e) });
        return false;
      }
    },
    [api, toast],
  );

  const setSignedChoice = useCallback(
    (src: string, include: boolean) => {
      const s = sources[src];
      if (!s) return;
      setIncludeSigned((cur) => {
        const n = new Set(cur);
        if (include) n.add(src);
        else n.delete(src);
        return n;
      });
      const without = pagesRef.current.filter((p) => p.src !== src);
      dispatch({ type: "set", pages: include ? [...without, ...s.pages.map((_, i) => ({ key: newKey(), src, index: i, rotate: 0 }))] : without });
    },
    [sources],
  );

  const removeSource = useCallback(
    async (src: string) => {
      dispatch({ type: "set", pages: pagesRef.current.filter((p) => p.src !== src) });
      setSourceOrder((cur) => cur.filter((x) => x !== src));
      setSources((cur) => {
        const { [src]: _gone, ...rest } = cur;
        return rest;
      });
      try {
        await api.remove(src);
      } catch {
        /* server forgets it on restart anyway */
      }
    },
    [api],
  );

  const clearAll = useCallback(async () => {
    dispatch({ type: "reset" });
    setSources({});
    setSourceOrder([]);
    setSelection(new Set());
    setIncludeSigned(new Set());
    setOutName("");
    try {
      await api.clear();
    } catch (e) {
      toast({ kind: "error", title: "Couldn't clear", description: msg(e) });
    }
  }, [api, toast]);

  // ---- page edits -------------------------------------------------------------------------
  const rotate = useCallback((keys: string[], delta: number) => {
    const set = new Set(keys);
    dispatch({ type: "set", pages: pagesRef.current.map((p) => (set.has(p.key) ? { ...p, rotate: (((p.rotate + delta) % 360) + 360) % 360 } : p)) });
  }, []);

  const removePages = useCallback((keys: string[]) => {
    const set = new Set(keys);
    dispatch({ type: "set", pages: pagesRef.current.filter((p) => !set.has(p.key)) });
    setSelection((s) => new Set([...s].filter((k) => !set.has(k))));
  }, []);

  const movePages = useCallback((keys: string[], toIndex: number) => {
    const set = new Set(keys);
    const cur = pagesRef.current;
    const moving = cur.filter((p) => set.has(p.key));
    const before = cur.slice(0, toIndex).filter((p) => !set.has(p.key)).length;
    const rest = cur.filter((p) => !set.has(p.key));
    const next = [...rest.slice(0, before), ...moving, ...rest.slice(before)];
    if (next.every((p, i) => p.key === cur[i]?.key)) return;
    dispatch({ type: "set", pages: next });
  }, []);

  const select = useCallback((key: string, how: "only" | "toggle" | "range") => {
    setSelection((cur) => {
      if (how === "toggle") {
        const n = new Set(cur);
        if (n.has(key)) n.delete(key);
        else n.add(key);
        anchor.current = key;
        return n;
      }
      if (how === "range" && anchor.current) {
        const ks = pagesRef.current.map((p) => p.key);
        const a = ks.indexOf(anchor.current);
        const b = ks.indexOf(key);
        if (a >= 0 && b >= 0) return new Set(ks.slice(Math.min(a, b), Math.max(a, b) + 1));
      }
      anchor.current = key;
      return new Set([key]);
    });
  }, []);

  const thumb = useCallback(
    (src: string, index: number, width: number) => {
      const k = `${src}:${index}:${width}`;
      let p = thumbCache.get(k);
      if (!p) {
        p = api.thumb(src, index, width);
        thumbCache.set(k, p);
        while(thumbCache.size>240){
          const oldest=thumbCache.keys().next().value!;
          const evicted=thumbCache.get(oldest)!;
          thumbCache.delete(oldest);
          void evicted.then(t=>setTimeout(()=>URL.revokeObjectURL(t.url),5000),()=>{});
        }
        p.then(
          (t) => setBlank((b) => (b[`${src}:${index}`] === t.blank ? b : { ...b, [`${src}:${index}`]: t.blank })),
          () => thumbCache.delete(k),
        );
      }
      return p;
    },
    [api],
  );

  const blankKeys = useMemo(() => pages.filter((p) => (blank[`${p.src}:${p.index}`] ?? 0) >= BLANK_THRESHOLD).map((p) => p.key), [blank, pages]);

  // ---- Phase 2 options ---------------------------------------------------------------------------
  const usedIds = useMemo(() => [...new Set(pages.map((p) => p.src))], [pages]);
  const lockedSources = useMemo(
    () => usedIds.map((id) => sources[id]).filter((x): x is Source => !!x && x.pw_group !== null),
    [usedIds, sources],
  );
  const groups = useMemo(() => [...new Set(lockedSources.map((x) => x.pw_group))], [lockedSources]);
  const sharedLockSource = groups.length === 1 ? lockedSources[0]! : null;
  const groupKey = groups.join(",");
  // Re-lock is pre-ticked whenever a locked file is on the workbench (decided with Aaditya).
  // When the last locked file leaves, the auto-ticked lock goes with it (it would have no password).
  const prevGroupKey = useRef("");
  useEffect(() => {
    if (groupKey) {
      setLockOn(true);
      setLockSame(groups.length === 1);
    } else if (prevGroupKey.current) {
      setLockOn(false);
      setLockSame(true);
    }
    prevGroupKey.current = groupKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupKey]);
  const lockProblem = !lockOn || (lockSame && sharedLockSource)
    ? null
    : !lockPw
      ? "Type a password, or turn off Lock with password."
      : lockPw !== lockPw2
        ? "The two passwords don't match."
        : null;

  // Typed passwords don't outlive the files they were for.
  useEffect(() => {
    if (usedIds.length) return;
    setLockPw("");
    setLockPw2("");
  }, [usedIds.length]);

  const cleanable = useMemo(() => {
    if (usedIds.length !== 1) return false;
    const src = sources[usedIds[0]!];
    if (!src || src.kind !== "pdf" || pages.length !== src.pages.length) return false;
    return pages.every((p, i) => p.index === i && p.rotate === 0);
  }, [usedIds, sources, pages]);
  const markedSource = pages[0]?.src;
  useEffect(() => { setMarks({}); }, [markedSource]);
  const setMode = useCallback((m: Mode) => setModeRaw(m), []);


  // ---- export -------------------------------------------------------------------------------
  const buildSpec = useCallback(
    (forPreview = false): ExportSpec => {
      const lock: LockOption = !lockOn
        ? null
        : (lockSame && sharedLockSource) || forPreview
          ? { same: true }
          : { password: lockPw };
      const spec: ExportSpec = {
        mode: mode === "clean" && !cleanable ? "merge" : mode,
        pages: pages.map((p) => ({ src: p.src, index: p.index, rotate: p.rotate })),
        include_signed: [...includeSigned],
        output: { dir: outDir, name: mode === "clean" && !cleanable ? "Cleaned.pdf" : mode === "merge" && outName.trim() ? outName.trim() : null },
        options: {
          image_page: imagePage,
          bookmarks,
          target_kb: target, review: "preview",
          marks, ocr,
          compress,
          scrub: { info: scrubInfo, attachments: scrubAttachments, scripts: scrubScripts },
          lock,
        },
      };
      if (mode === "split") spec.split = { by: splitBy, ranges, per_range: perRange, every, front_matter: true };
      return spec;
    },
    [cleanable, bookmarks, target, marks, ocr, compress, every, imagePage, includeSigned, lockOn, lockPw, lockSame, mode, outDir, outName, pages, perRange, ranges, scrubAttachments, scrubInfo, scrubScripts, sharedLockSource, splitBy],
  );

  const poll = useRef<number | null>(null);
  const pollJob = useCallback(() => {
    if (poll.current) window.clearTimeout(poll.current);
    const tick = async () => {
      try {
        const { job: j } = await api.job();
        setJob(j);
        if (j && j.status === "running") poll.current = window.setTimeout(tick, 200);
      } catch (e) {
        toast({ kind: "error", title: "Lost track of the export", description: msg(e) });
      }
    };
    poll.current = window.setTimeout(tick, 120);
  }, [api, toast]);

  const startExport = useCallback(async () => {
    try {
      const { job: j } = await api.exportPdf(buildSpec());
      setJob(j);
      pollJob();
    } catch (e) {
      toast({ kind: "error", title: "Can't export yet", description: msg(e) });
    }
  }, [api, buildSpec, pollJob, toast]);

  const pickOutDir = useCallback(async () => {
    try {
      const { path } = await api.pickFolder(outDir ?? undefined);
      if (path) setOutDir(path);
    } catch (e) {
      toast({ kind: "error", title: "Couldn't open the folder picker", description: msg(e) });
    }
  }, [api, outDir, toast]);

  const value = useMemo<Store>(
    () => ({
      api,
      sources,
      sourceOrder,
      pages,
      canUndo: hist.past.length > 0,
      canRedo: hist.future.length > 0,
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      selection,
      select,
      selectAll: () => setSelection(new Set(pagesRef.current.map((p) => p.key))),
      clearSelection: () => setSelection(new Set()),
      addViaPicker,
      addDropped,
      adding,
      unlock,
      includeSigned,
      setSignedChoice,
      removeSource,
      clearAll,
      rotate,
      removePages,
      movePages,
      blank,
      thumb,
      blankKeys,
      mode,
      setMode,
      cleanable,
      splitBy,
      setSplitBy,
      ranges,
      setRanges,
      perRange,
      setPerRange,
      every,
      setEvery,
      outName,
      setOutName,
      outDir,
      pickOutDir,
      imagePage,
      setImagePage,
      bookmarks,
      setBookmarks,
      compress,
      target, setTarget, marks, setMarks, ocr, setOcr,
      setCompress,
      scrubInfo,
      setScrubInfo,
      scrubAttachments,
      setScrubAttachments,
      scrubScripts,
      setScrubScripts,
      lockOn,
      setLockOn,
      lockSame,
      setLockSame,
      lockPw,
      setLockPw,
      lockPw2,
      setLockPw2,
      sharedLockSource,
      lockedSources,
      lockProblem,
      buildSpec,
      preview: (spec) => api.plan(spec),
      job,
      startExport,
      cancelExport: async () => {
        await api.cancel();
      },
      dismissJob: () => setJob(null),
      reveal: (path) => void api.reveal(path),
      downloads,
      stopped,
      stop: async () => {
        try {
          await api.shutdown();
        } finally {
          setStopped(true);
        }
      },
    }),
    [api, sources, sourceOrder, pages, hist.past.length, hist.future.length, selection, select, addViaPicker, addDropped, adding, unlock, includeSigned, setSignedChoice, removeSource, clearAll, rotate, removePages, movePages, blank, thumb, blankKeys, mode, splitBy, ranges, perRange, every, outName, outDir, pickOutDir, imagePage, bookmarks, target, marks, ocr, compress, scrubInfo, scrubAttachments, scrubScripts, lockOn, lockSame, lockPw, lockPw2, sharedLockSource, lockedSources, lockProblem, cleanable, setMode, buildSpec, job, startExport, downloads, stopped],
  );

  return <Ctx.Provider value={value}>
    <input ref={picker} hidden type="file" multiple
      accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.webp,.heic,.heif,.bmp,.gif"
      onChange={event=>{
        const files=Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value="";
        if(files.length) void addDropped(files);
      }}/>
    {children}</Ctx.Provider>;
}
