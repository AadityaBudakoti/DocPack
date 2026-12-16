import { useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Dialog, NumberField, SegmentedControl, Switch } from "@lib/react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import type { Job, Mode, OutputResult, PlanPreview, RangeCheck, SplitBy } from "../types";
import { formatBytes, formatCount, plural, splitPath } from "../format";
import { Badge, Meter } from "./ui";
import { IconBroom, IconCheck, IconFolder, IconLock, IconMerge, IconReveal, IconSplit, IconVerified, IconWarning } from "./icons";
import { post } from "../api";
import { OptionsPanel } from "./Options";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

function RangeInput() {
  const s = useStore();
  const [check, setCheck] = useState<RangeCheck | null>(null);
  const text = useDebounced(s.ranges, 220);
  const n = s.pages.length;
  useEffect(() => {
    if (!text.trim()) {
      setCheck(null);
      return;
    }
    let alive = true;
    s.api.validateRanges(text, n).then((r) => alive && setCheck(r), () => undefined);
    return () => {
      alive = false;
    };
  }, [text, n, s.api]);
  const err = check && !check.ok;
  return (
    <div className="dp-field">
      <label htmlFor="dp-ranges" className="dp-field__label">
        Pages <span className="dp-muted">(as numbered on the workbench, 1–{n})</span>
      </label>
      <input
        id="dp-ranges"
        className="dp-input dp-input--mono"
        placeholder="e.g. 1-3, 5, 8-end"
        value={s.ranges}
        onChange={(e) => s.setRanges(e.target.value)}
        spellCheck={false}
        aria-invalid={err || undefined}
        aria-describedby="dp-ranges-msg"
      />
      <p id="dp-ranges-msg" className="dp-field__msg" data-tone={err ? "red" : undefined} aria-live="polite">
        {err && check?.position !== undefined && (
          <span className="dp-caret" aria-hidden="true">
            {s.ranges.slice(0, check.position)}
            <mark>▲</mark>
          </span>
        )}
        {err
          ? check?.error
          : check?.ok
            ? `${plural(check.count ?? 0, "page")}${check.duplicates?.length ? ` (page ${check.duplicates.join(", ")} more than once)` : ""}`
            : "Commas between items, dashes for ranges. “end” means the last page."}
      </p>
      <Checkbox checked={s.perRange} onCheckedChange={s.setPerRange}>
        One file per range
      </Checkbox>
    </div>
  );
}

export function ExportPanel() {
  const s = useStore();
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const spec = s.buildSpec(true);
  const specKey = useDebounced(JSON.stringify(spec), 260);
  const used = useMemo(() => [...new Set(s.pages.map((p) => p.src))].map((id) => s.sources[id]).filter(Boolean), [s.pages, s.sources]);
  const hasImages = used.some((x) => x?.kind === "image");
  const singlePdf = used.length === 1 && used[0]?.kind === "pdf";
  const canChapters = singlePdf && !!used[0]?.flags.includes("bookmarks");
  const running = s.job?.status === "running";

  useEffect(() => {
    if (!s.pages.length) return;
    let alive = true;
    s.preview(JSON.parse(specKey)).then(
      (p) => {
        if (!alive) return;
        setPreview(p);
        setPreviewErr(null);
      },
      (e: unknown) => {
        if (!alive) return;
        setPreview(null);
        setPreviewErr(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specKey]);

  const splitOptions: { value: SplitBy; label: string; disabled?: boolean }[] = [
    { value: "ranges", label: "Pages" },
    { value: "every", label: "Every N" },
    { value: "bookmarks", label: "Chapters", disabled: !canChapters },
    { value: "single", label: "Each page" },
  ];
  const outputs = preview?.outputs ?? [];
  const folder = s.outDir ?? preview?.folder ?? "";

  return (
    <section className="dp-card lk-glass dp-export" aria-labelledby="dp-export-h">
      <h2 id="dp-export-h" className="dp-card__title">
        Make
      </h2>
      <SegmentedControl<Mode>
        aria-label="What to make"
        value={s.mode}
        onValueChange={s.setMode}
        options={[
          { value: "merge", label: "Merge", icon: <IconMerge size={16} /> },
          { value: "split", label: "Split", icon: <IconSplit size={16} /> },
          { value: "clean", label: "Clean up", icon: <IconBroom size={16} /> },
        ]}
      />
      {s.mode === "clean" && !s.cleanable && (
        <p className="dp-muted dp-small dp-export__modehint">The cleaned copy will use the current page order and rotations. Redaction requires a single unedited PDF.</p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {s.mode === "clean" ? (
          <motion.div key="clean" className="dp-export__body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <p className="dp-small">
              Choose what to remove below, then select Save cleaned copy. Your original files stay unchanged.
            </p>
          </motion.div>
        ) : s.mode === "merge" ? (
          <motion.div key="merge" className="dp-export__body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <div className="dp-field">
              <label htmlFor="dp-name" className="dp-field__label">
                File name
              </label>
              <input id="dp-name" className="dp-input" placeholder={outputs[0]?.name ?? "merged.pdf"} value={s.outName} onChange={(e) => s.setOutName(e.target.value)} spellCheck={false} />
            </div>
            {used.length > 1 && (
              <Switch checked={s.bookmarks} onCheckedChange={s.setBookmarks}>
                Add a bookmark for each file
              </Switch>
            )}
          </motion.div>
        ) : (
          <motion.div key="split" className="dp-export__body" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <SegmentedControl<SplitBy> aria-label="How to split" size="sm" value={s.splitBy} onValueChange={s.setSplitBy} options={splitOptions} />
            {s.splitBy === "ranges" && <RangeInput />}
            {s.splitBy === "every" && (
              <div className="dp-field">
                <NumberField label="Pages per file" value={s.every} onValueChange={(v) => s.setEvery(Math.max(1, Math.round(v || 1)))} min={1} max={Math.max(1, s.pages.length)} step={1} size={4} />
              </div>
            )}
            {s.splitBy === "bookmarks" && <p className="dp-muted dp-small">One file per top-level bookmark. Pages before the first one become “00_Front_Matter.pdf”.</p>}
            {s.splitBy === "single" && <p className="dp-muted dp-small">One PDF for every page on the workbench.</p>}
          </motion.div>
        )}
      </AnimatePresence>

      {hasImages && (
        <div className="dp-field">
          <span className="dp-field__label" aria-hidden="true">
            Image pages
          </span>
          <SegmentedControl<"a4" | "letter" | "image">
            aria-label="Image pages"
            size="sm"
            value={s.imagePage}
            onValueChange={s.setImagePage}
            options={[
              { value: "a4", label: "A4" },
              { value: "letter", label: "Letter" },
              { value: "image", label: "Image size" },
            ]}
          />
        </div>
      )}

      <OptionsPanel />

      <div className="dp-field">
        <span className="dp-field__label">Save to</span>
        <div className="dp-folder">
          <IconFolder size={16} />
          <span className="dp-folder__path" title={folder}>
            <bdi dir="ltr">{folder || "…"}</bdi>
          </span>
          <Button size="sm" variant="plain" magnetic={false} onClick={() => void s.pickOutDir()}>
            Change…
          </Button>
        </div>
      </div>

      <div className="dp-export__preview" aria-live="polite">
        {previewErr ? (
          <p className="dp-field__msg" data-tone="red">
            <IconWarning size={15} /> {previewErr}
          </p>
        ) : outputs.length > 0 ? (
          <>
            <p className="dp-small">
              Makes{" "}
              <strong>
                {outputs.length === 1 ? outputs[0]!.name : plural(outputs.length, "file")}
              </strong>
              {outputs.length === 1 && ` (${plural(outputs[0]!.pages, "page")})`}
            </p>
            {outputs.length > 1 && (
              <ul className="dp-outlist" role="list">
                {outputs.slice(0, 4).map((o) => (
                  <li key={o.name}>
                    <bdi>{o.name}</bdi> <span className="dp-muted">· {plural(o.pages, "page")}</span>
                  </li>
                ))}
                {outputs.length > 4 && <li className="dp-muted">and {formatCount(outputs.length - 4)} more</li>}
              </ul>
            )}
          </>
        ) : null}
      </div>

      <Button variant="filled" size="lg" className="dp-export__go" disabled={!!previewErr || !outputs.length || running || !!s.lockProblem} onClick={() => void s.startExport()}>
        {s.mode === "clean" ? "Save cleaned copy" : outputs.length > 1 ? `Make ${formatCount(outputs.length)} PDFs` : "Make PDF"}
      </Button>
      {s.lockProblem && outputs.length > 0 && (
        <p className="dp-field__msg dp-small" data-tone="orange">
          {s.lockProblem}
        </p>
      )}
      <p className="dp-export__trust dp-muted">
        <IconVerified size={15} /> Every page is compared with its original before anything is saved. Names already in use get a number, so nothing is overwritten.
      </p>
    </section>
  );
}

// ---- progress + results -----------------------------------------------------------------------
const EMPTY_JOB: Job = {
  id: "",
  status: "done",
  stage: "done",
  outputs_total: 0,
  outputs_done: 0,
  pages_total: 0,
  pages_checked: 0,
  current: "",
  results: [],
  error: null,
  elapsed: 0,
};

const STAGES = [
  { id: "building", label: "Building" },
  { id: "finishing", label: "Packing and cleaning" },
  { id: "checking", label: "Checking every page" },
  { id: "saving", label: "Saving" },
] as const;

export function JobDialog() {
  const s = useStore();
  // Keep the last job around while the dialog animates closed.
  const [zoom,setZoom]=useState(100);
  const [shown, setShown] = useState<Job | null>(s.job);
  useEffect(() => {
    if (s.job) setShown(s.job);
  }, [s.job]);
  // Always mounted: the library Dialog misbehaves if it mounts already open.
  const j: Job = shown ?? EMPTY_JOB;
  const running = j.status === "running";
  const stageIdx = STAGES.findIndex((x) => x.id === j.stage);
  const okCount = j.results.filter((r) => r.status === "done").length;
  const tiles = Math.min(j.pages_total, 96);
  const lit = j.pages_total ? Math.round((j.pages_checked / j.pages_total) * tiles) : 0;
  const title = running
    ? j.outputs_total > 1
      ? `Making ${formatCount(j.outputs_done + 1)} of ${formatCount(j.outputs_total)}`
      : "Making your PDF"
    : j.status === "done"
      ? okCount > 1
        ? `${formatCount(okCount)} PDFs made and verified`
        : "PDF made and verified"
      : j.status === "cancelled"
        ? "Stopped"
        : okCount
          ? `${okCount} of ${j.results.length} made`
          : "Nothing was saved";

  return (
    <Dialog
      open={!!s.job}
      onOpenChange={(o) => !o && !running && s.dismissJob()}
      onAfterClose={() => setShown(null)}
      title={title}
      description={running ? "Nothing is saved until every page has been checked." : undefined}
      width={j.preview?1020:620}
      footer={
        running ? (
          <Button variant="plain" magnetic={false} onClick={() => void s.cancelExport()}>
            Stop
          </Button>
        ) : (
          <Button variant="filled" magnetic={false} data-autofocus onClick={s.dismissJob}>
            Done
          </Button>
        )
      }
    >
      {running ? (
        <div className="dp-job">
          {j.preview && <section>
            <h3>Review the compressed copy · {formatBytes(j.preview.bytes)}</h3>
            <p>Page 1 is shown below. All pages will be flattened. Links, forms, attachments and existing text layers will be removed. Check that the text is legible.</p>
            <label>Zoom · {zoom}% <input type="range" min={100} max={350} value={zoom} onChange={e=>setZoom(+e.target.value)}/></label>
            <div className="split-compare">
              {[j.preview.original,j.preview.image].map((src,i)=><div key={i}>
                <strong>{i?"Compressed":"Original"} · {formatBytes(i?j.preview!.bytes:j.preview!.before)}</strong>
                <div onScroll={e=>{
                  const el=e.currentTarget,other=el.parentElement!.parentElement!.children[1-i]!.lastElementChild!;
                  if(Math.abs(other.scrollTop-el.scrollTop)>1)other.scrollTop=el.scrollTop;
                  if(Math.abs(other.scrollLeft-el.scrollLeft)>1)other.scrollLeft=el.scrollLeft;
                }}><img alt={i?"Compressed first page":"Original first page"} src={"data:image/png;base64,"+src} style={{width:zoom+"%",maxWidth:"none"}}/></div>
              </div>)}
            </div>
            <Button variant="filled" onClick={() => void post("/api/approve", {token:j.preview?.token})}>Save compressed copy</Button>
          </section>}
          <ol className="dp-job__stages" role="list">
            {STAGES.map((st, i) => (
              <li key={st.id} data-state={i < stageIdx ? "done" : i === stageIdx ? "active" : "todo"}>
                <span className="dp-job__dot" aria-hidden="true">
                  {i < stageIdx && <IconCheck size={12} />}
                </span>
                {st.label}
              </li>
            ))}
          </ol>
          <div className="dp-tiles" aria-hidden="true">
            {Array.from({ length: tiles }, (_, i) => (
              <motion.span key={i} className="dp-tile" initial={false} animate={{ scale: i < lit ? [1.35, 1] : 1 }} data-lit={i < lit || undefined} transition={{ duration: 0.3 }} />
            ))}
          </div>
          <Meter value={j.pages_total ? j.pages_checked / j.pages_total : undefined} label="Pages checked" tone="green" />
          <p className="dp-small" aria-live="polite">
            {formatCount(j.pages_checked)} of {formatCount(j.pages_total)} pages checked
            {j.current && (
              <span className="dp-muted">
                {" "}
                · <bdi>{j.current}</bdi>
              </span>
            )}
          </p>
        </div>
      ) : (
        <ul className="dp-results" role="list">
          {j.results.map((r, i) => (
            <motion.li key={r.name + i} className="dp-result" data-status={r.status} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.05 }}>
              <div className="dp-result__head">
                {r.status === "done" ? (
                  <motion.span className="dp-result__ok" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.1 + Math.min(i, 8) * 0.05 }}>
                    <IconCheck size={14} />
                  </motion.span>
                ) : (
                  <span className="dp-result__bad">
                    <IconWarning size={14} />
                  </span>
                )}
                <strong className="dp-result__name">
                  <bdi>{r.name}</bdi>
                </strong>
                {r.status === "done" ? (
                  <Badge tone="green" icon={<IconVerified size={12} />}>
                    {plural(r.pages, "page")} verified
                  </Badge>
                ) : (
                  <Badge tone={r.status === "cancelled" ? "gray" : "red"}>{r.status === "cancelled" ? "Stopped" : "Not saved"}</Badge>
                )}
                {r.bytes !== undefined && <SizeLine r={r} />}
                {r.locked && (
                  <Badge tone="blue" icon={<IconLock size={12} />}>
                    Locked
                  </Badge>
                )}
                {r.path && (
                  <Button size="sm" variant="plain" magnetic={false} leadingIcon={<IconReveal size={14} />} onClick={() => s.reveal(r.path!)} aria-label={`Show ${r.name} in its folder`}>
                    Show
                  </Button>
                )}
              </div>
              {r.error && <p className="dp-result__msg">{r.error}</p>}
              {r.problems.length > 0 && (
                <ul className="dp-result__problems" role="list">
                  {r.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {r.notes.length > 0 && (
                <ul className="dp-result__notes dp-muted" role="list">
                  {[...new Set(r.notes)].map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
            </motion.li>
          ))}
          {j.results.length > 0 && j.results[0]?.path && (
            <li className="dp-muted dp-small dp-results__where">Saved in {splitPath(j.results[0].path).dir}. Your original files weren't changed.</li>
          )}
        </ul>
      )}
    </Dialog>
  );
}

function SizeLine({ r }: { r: OutputResult }) {
  const after = r.bytes ?? 0;
  const before = r.bytes_before;
  const compact = r.notes.some((n) => n.startsWith("Already compact"));
  if (!before || compact || after >= before) {
    return (
      <span className="dp-muted dp-small">
        {formatBytes(after)}
        {compact && " · already compact"}
      </span>
    );
  }
  const pct = Math.round((1 - after / before) * 100);
  return (
    <span className="dp-small dp-size" title={`${formatBytes(before)} before`}>
      <span className="dp-muted">{formatBytes(before)} →</span> {formatBytes(after)}{" "}
      {pct >= 1 && <strong className="dp-size__pct">{pct}% smaller</strong>}
    </span>
  );
}
