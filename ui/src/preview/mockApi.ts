// Preview-only fake DocPack backend with made-up documents. Never in the production bundle.
import type { Api, Thumb } from "../api";
import type { AddResult, AppState, ExportSpec, Job, OutputResult, PlanPreview, RangeCheck, Source, SourceFlag } from "../types";

const DL = "C:\\Users\\you\\Downloads";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let seq = 0;
const id = () => `s${++seq}`;

type Look = { title: string; accent: string; kind: "doc" | "statement" | "form" | "photo" | "scan" | "agreement" };
const looks = new Map<string, Look>();
const blanks = new Set<string>();
const titles = new Map<string, string[]>();

function src(name: string, pages: number, look: Look, extra: Partial<Source> = {}, size: [number, number] = [595, 842]): Source {
  const s: Source = {
    id: id(),
    path: `${DL}\\${name}`,
    name,
    size: Math.round((pages * 180 + Math.random() * 400) * 1024),
    kind: name.toLowerCase().endsWith(".pdf") ? "pdf" : "image",
    pages: Array.from({ length: pages }, () => ({ w: size[0], h: size[1], rotate: 0 })),
    flags: [],
    notes: [],
    error: null,
    needs_password: false,
    wrong_password: false,
    pw_group: null,
    blocked: null,
    uploaded: false,
    ...extra,
  };
  looks.set(s.id, look);
  return s;
}

function initial(): Source[] {
  const tax = src("Tax_Return_2025.pdf", 6, { title: "Income Tax Return", accent: "#e0254a", kind: "doc" }, { flags: ["bookmarks", "attachments", "active_content"] as SourceFlag[] });
  titles.set(tax.id, ["Summary", "Income", "Deductions", "Tax paid", "Refund", "Declaration"]);
  const scan = src("Scan_0042.pdf", 4, { title: "Scanned letter", accent: "#7a7a85", kind: "scan" }, { flags: ["repaired"] as SourceFlag[], notes: ["It was damaged; DocPack repaired it in memory. Check the pages look right."] }, [612, 792]);
  blanks.add(`${scan.id}:1`);
  const photo = src("Passport_Scan.jpg", 1, { title: "ID photo", accent: "#2f7cf6", kind: "photo" }, { pages: [{ w: 3024, h: 2016, rotate: 0 }] });
  const bank = src("Bank_Statement_Nov.pdf", 3, { title: "Account statement", accent: "#16a34a", kind: "statement" }, { flags: ["encrypted"] as SourceFlag[], needs_password: true });
  const signed = src("Rental_Agreement_signed.pdf", 4, { title: "Rental agreement", accent: "#9333ea", kind: "agreement" }, { flags: ["signed", "forms"] as SourceFlag[] });
  return [tax, scan, photo, bank, signed];
}

// ---- page drawings -----------------------------------------------------------------------------
function drawPage(sid: string, index: number, width: number): Promise<Thumb> {
  const s = state.sources.find((x) => x.id === sid)!;
  const look = looks.get(sid)!;
  const info = s.pages[index]!;
  const aspect = info.h / info.w;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.round(width * aspect);
  const g = c.getContext("2d")!;
  const u = width / 220;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  if (blanks.has(`${sid}:${index}`)) return toThumb(c, 0.999);
  if (look.kind === "photo") {
    const grd = g.createLinearGradient(0, 0, c.width, c.height);
    grd.addColorStop(0, "#c9dcf5");
    grd.addColorStop(1, "#9db7de");
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff";
    g.fillRect(12 * u, 14 * u, c.width - 24 * u, c.height - 28 * u);
    g.fillStyle = "#e6c9a8";
    g.beginPath();
    g.ellipse(50 * u, c.height / 2 - 4 * u, 22 * u, 28 * u, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#9aa6b6";
    for (let i = 0; i < 5; i++) g.fillRect(90 * u, (30 + i * 14) * u, (100 - i * 9) * u, 5 * u);
    return toThumb(c, 0.2);
  }
  const m = 16 * u;
  g.fillStyle = look.accent;
  g.fillRect(m, m, 36 * u, 8 * u);
  g.fillStyle = "#1d1d22";
  g.font = `600 ${11 * u}px system-ui, sans-serif`;
  const t = titles.get(sid)?.[index] ?? look.title;
  g.fillText(index === 0 ? look.title : t, m, m + 26 * u);
  g.fillStyle = "#c8cad0";
  let y = m + 40 * u;
  const lines = look.kind === "scan" ? 16 : 13;
  for (let i = 0; i < lines && y < c.height - m; i++) {
    const w = (c.width - 2 * m) * (0.55 + ((i * 37 + index * 13) % 40) / 100);
    g.fillRect(m, y, w, 4 * u);
    y += 10 * u;
    if (i === 5 && look.kind !== "scan") {
      g.fillStyle = look.kind === "statement" ? "#e8f5ec" : "#f1f2f4";
      g.fillRect(m, y, c.width - 2 * m, 34 * u);
      g.fillStyle = "#c8cad0";
      y += 42 * u;
    }
  }
  if (look.kind === "agreement" && index === s.pages.length - 1) {
    g.strokeStyle = "#2a2a8f";
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.moveTo(c.width - 90 * u, c.height - 40 * u);
    g.bezierCurveTo(c.width - 70 * u, c.height - 70 * u, c.width - 50 * u, c.height - 20 * u, c.width - 25 * u, c.height - 45 * u);
    g.stroke();
  }
  if (look.kind === "scan") {
    g.globalAlpha = 0.06;
    g.fillStyle = "#000";
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
  }
  g.fillStyle = "#9a9ca3";
  g.font = `${8 * u}px system-ui, sans-serif`;
  g.fillText(String(index + 1), c.width / 2 - 3 * u, c.height - 8 * u);
  return toThumb(c, 0.4);
}

function toThumb(c: HTMLCanvasElement, blank: number): Promise<Thumb> {
  return new Promise((res) => c.toBlob((b) => res({ url: URL.createObjectURL(b!), blank }), "image/png"));
}

// ---- ranges (same rules as docpack/ranges.py) ----------------------------------------------------
function parseRanges(text: string, n: number): { items: number[][]; dups: number[] } | { error: string; position: number } {
  const s = text.replace(/[，；;]/g, ",").replace(/[–—－‐]/g, "-");
  if (!s.trim()) return { error: "Type the pages you want, like 1-3, 5, 8-end.", position: 0 };
  const items: number[][] = [];
  let pos = 0;
  for (const raw of s.split(",")) {
    const start = pos + (raw.length - raw.trimStart().length);
    const part = raw.trim();
    pos += raw.length + 1;
    if (!part) return { error: "There's an empty item between commas.", position: start };
    const m = /^(end(?:\s*-\s*\d+)?|\d+)(?:\s*-\s*(end(?:\s*-\s*\d+)?|\d+))?$/i.exec(part);
    if (!m) return { error: `“${part}” isn't a page or a range.`, position: start };
    const page = (tok: string) => {
      const t = tok.replace(/\s+/g, "").toLowerCase();
      return t === "end" ? n : t.startsWith("end-") ? n - Number(t.slice(4)) : Number(t);
    };
    const a = page(m[1]!);
    const b = m[2] ? page(m[2]) : a;
    for (const v of [a, b]) if (v < 1 || v > n) return { error: `Page ${v} doesn't exist (this document has ${n} pages).`, position: start };
    const step = b >= a ? 1 : -1;
    const it: number[] = [];
    for (let v = a; step > 0 ? v <= b : v >= b; v += step) it.push(v - 1);
    items.push(it);
  }
  const seen = new Set<number>();
  const dups: number[] = [];
  for (const p of items.flat()) {
    if (seen.has(p) && !dups.includes(p)) dups.push(p);
    seen.add(p);
  }
  return { items, dups };
}

function outputsFor(spec: ExportSpec): { name: string; pages: number }[] {
  if (!spec.pages.length) throw new Error("There are no pages to export.");
  for (const p of spec.pages) {
    const s = state.sources.find((x) => x.id === p.src)!;
    if (s.flags.includes("signed") && !spec.include_signed.includes(s.id)) throw new Error(`${s.name} is digitally signed. Choose Skip, or Include anyway (the signature will be removed).`);
  }
  const first = state.sources.find((x) => x.id === spec.pages[0]!.src)!;
  const stem = first.name.replace(/\.[^.]+$/, "");
  const today = new Date().toISOString().slice(0, 10);
  const n = spec.pages.length;
  if (spec.mode === "clean") {
    const src = first;
    const unchanged = new Set(spec.pages.map((p) => p.src)).size === 1 && spec.pages.length === src.pages.length && spec.pages.every((p, i) => p.index === i && !p.rotate);
    if (!unchanged || src.kind !== "pdf") throw new Error("Clean up works on one PDF with its pages unchanged. Use Merge to save your changes.");
    return [{ name: `${stem}_clean.pdf`, pages: n }];
  }
  if (spec.mode === "merge") {
    const many = new Set(spec.pages.map((p) => p.src)).size > 1;
    let name = spec.output?.name || `${stem}_${many ? "merged" : "edited"}_${today}.pdf`;
    if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";
    return [{ name, pages: n }];
  }
  const sp = spec.split!;
  const pad = (x: number, w = 3) => String(x).padStart(w, "0");
  if (sp.by === "ranges") {
    const r = parseRanges(sp.ranges ?? "", n);
    if ("error" in r) throw new Error(r.error);
    if (sp.per_range) return r.items.map((it) => ({ name: `${stem}_p${pad(it[0]! + 1)}${it.length > 1 ? "-" + pad(it[it.length - 1]! + 1) : ""}.pdf`, pages: it.length }));
    return [{ name: `${stem}_extract_${today}.pdf`, pages: r.items.flat().length }];
  }
  if (sp.by === "every") {
    const k = Math.max(1, sp.every ?? 1);
    return Array.from({ length: Math.ceil(n / k) }, (_, i) => ({ name: `${stem}_part_${pad(i + 1)}.pdf`, pages: Math.min(k, n - i * k) }));
  }
  if (sp.by === "single") return Array.from({ length: n }, (_, i) => ({ name: `${stem}_page_${pad(i + 1)}.pdf`, pages: 1 }));
  const t = titles.get(first.id) ?? [];
  return spec.pages.map((p, i) => ({ name: `${pad(i + 1, 2)}_${t[p.index] ?? `Part ${i + 1}`}.pdf`, pages: 1 }));
}

// ---- state + jobs ---------------------------------------------------------------------------------
const state: { sources: Source[]; job: Job | null } = { sources: initial(), job: null };
let cancel = false;

async function runJob(spec: ExportSpec) {
  const outs = outputsFor(spec);
  const job: Job = { id: "j1", status: "running", stage: "building", outputs_total: outs.length, outputs_done: 0, pages_total: outs.reduce((a, o) => a + o.pages, 0), pages_checked: 0, current: "", results: [], error: null, elapsed: 0 };
  state.job = job;
  const folder = spec.output?.dir || DL;
  for (const o of outs) {
    if (cancel) break;
    job.current = o.name;
    job.stage = "building";
    await sleep(350);
    job.stage = "finishing";
    await sleep(450);
    job.stage = "checking";
    for (let i = 0; i < o.pages; i++) {
      if (cancel) break;
      await sleep(110);
      job.pages_checked++;
    }
    job.stage = "saving";
    await sleep(150);
    const notes: string[] = [];
    const used = new Set(spec.pages.map((p) => p.src));
    for (const sid of used) {
      const s = state.sources.find((x) => x.id === sid)!;
      if (s.flags.includes("signed")) notes.push(`${s.name.replace(/\.pdf$/, "")}: the digital signature was removed (merging creates a new document). How it looks is kept.`);
      if (s.flags.includes("encrypted") && !spec.options?.lock) notes.push(`${s.name.replace(/\.pdf$/, "")}: this copy isn't password-protected. Turn on Lock with password to protect it.`);
    }
    const r: OutputResult = cancel
      ? { name: o.name, pages: o.pages, status: "cancelled", problems: [], notes: [], error: "Cancelled." }
      : (() => {
          const before = o.pages * 196_000 + 30_000;
          const opt = spec.options;
          if (opt?.scrub.info) notes.unshift("Removed author, software and dates.");
          const bytes = opt?.compress ? Math.round(before * 0.38) : before;
          return { name: o.name, pages: o.pages, status: "done" as const, path: `${folder}\\${o.name}`, bytes, bytes_before: before, locked: !!opt?.lock, problems: [], notes };
        })();
    job.results.push(r);
    job.outputs_done++;
  }
  job.stage = "done";
  job.status = cancel ? "cancelled" : "done";
}

const EXTRA: [string, number, Look, SourceFlag[]][] = [
  ["Application_Form.pdf", 2, { title: "University application", accent: "#f59e0b", kind: "form" }, ["forms"]],
  ["Electricity_Bill_Oct.pdf", 1, { title: "Electricity bill", accent: "#0ea5e9", kind: "statement" }, []],
];

export const mockApi: Api = {
  async state(): Promise<AppState> {
    await sleep(150);
    return { sources: state.sources, job: state.job, downloads: DL };
  },
  async pickFiles(): Promise<AddResult> {
    await sleep(500);
    const next = EXTRA.shift();
    if (!next) return { added: [], skipped: [], cancelled: true };
    const s = src(next[0], next[1], next[2], { flags: next[3] });
    state.sources.push(s);
    return { added: [s], skipped: [] };
  },
  async addPaths() {
    return { added: [], skipped: [] };
  },
  async upload(file) {
    await sleep(300);
    const s = src(file.name, 1, { title: file.name, accent: "#64748b", kind: "doc" }, { uploaded: true });
    state.sources.push(s);
    return { added: [s], skipped: [] };
  },
  async unlock(sid, password) {
    await sleep(350);
    const s = state.sources.find((x) => x.id === sid)!;
    if (password !== "demo") return { source: { ...s, wrong_password: true } };
    s.needs_password = false;
    s.wrong_password = false;
    s.pw_group = 0;
    return { source: { ...s } };
  },
  async remove(sid) {
    state.sources = state.sources.filter((x) => x.id !== sid);
  },
  async clear() {
    state.sources = [];
  },
  async thumb(sid, page, width) {
    await sleep(60 + Math.random() * 200);
    return drawPage(sid, page, width);
  },
  async validateRanges(text, pages): Promise<RangeCheck> {
    const r = parseRanges(text, pages);
    if ("error" in r) return { ok: false, error: r.error, position: r.position };
    return { ok: true, count: r.items.flat().length, items: r.items.length, duplicates: r.dups.map((d) => d + 1) };
  },
  async plan(spec): Promise<PlanPreview> {
    await sleep(80);
    return { outputs: outputsFor(spec), folder: spec.output?.dir || DL };
  },
  async exportPdf(spec) {
    if (state.job?.status === "running") throw new Error("An export is already running.");
    outputsFor(spec);
    cancel = false;
    void runJob(spec);
    await sleep(30);
    return { job: { ...state.job! } };
  },
  async job() {
    return { job: state.job ? { ...state.job, results: [...state.job.results] } : null };
  },
  async cancel() {
    cancel = true;
  },
  async pickFolder() {
    await sleep(400);
    return { path: "C:\\Users\\you\\Documents\\Taxes 2025" };
  },
  async reveal() {},
  async shutdown() {
    await sleep(200);
  },
};
