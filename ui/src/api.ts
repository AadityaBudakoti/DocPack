import type { AddResult, AppState, ExportSpec, Job, PlanPreview, RangeCheck, Source } from "./types";

export interface Thumb {
  url: string;
  blank: number;
}

export interface Api {
  state(): Promise<AppState>;
  pickFiles(initial?: string): Promise<AddResult>;
  addPaths(paths: string[]): Promise<AddResult>;
  /** A file dropped into the page: browsers don't reveal its path, so it's sent as bytes. */
  upload(file: File): Promise<AddResult>;
  unlock(src: string, password: string): Promise<{ source: Source }>;
  remove(src: string): Promise<void>;
  clear(): Promise<void>;
  thumb(src: string, page: number, width: number): Promise<Thumb>;
  validateRanges(ranges: string, pages: number): Promise<RangeCheck>;
  plan(spec: ExportSpec): Promise<PlanPreview>;
  exportPdf(spec: ExportSpec): Promise<{ job: Job }>;
  job(): Promise<{ job: Job | null }>;
  cancel(): Promise<void>;
  pickFolder(initial?: string): Promise<{ path: string | null }>;
  reveal(path: string): Promise<void>;
  shutdown(): Promise<void>;
}

export const token = () => document.querySelector<HTMLMetaElement>('meta[name="docpack-token"]')?.content ?? "";

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "X-DocPack-Token": token(), ...(init.headers ?? {}) } });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `DocPack returned ${res.status}.`;
    throw new Error(msg);
  }
  return data as T;
}

export const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });

export const httpApi: Api = {
  state: () => call("/api/state"),
  pickFiles: (initial) => post("/api/pick-files", { initial: initial ?? null }),
  addPaths: (paths) => post("/api/add", { paths }),
  upload: (file) =>
    call(`/api/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file }),
  unlock: (src, password) => post("/api/unlock", { src, password }),
  remove: async (src) => {
    await post("/api/remove", { src });
  },
  clear: async () => {
    await post("/api/clear");
  },
  thumb: async (src, page, width) => {
    const res = await fetch(`/api/thumb?src=${encodeURIComponent(src)}&page=${page}&w=${width}`, { headers: { "X-DocPack-Token": token() } });
    if (!res.ok) {
      let msg = "Couldn't draw this page.";
      try {
        msg = (await res.json()).error ?? msg;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    const blank = Number(res.headers.get("X-DocPack-Blank") ?? "0");
    return { url: URL.createObjectURL(await res.blob()), blank };
  },
  validateRanges: (ranges, pages) => post("/api/validate-ranges", { ranges, pages }),
  plan: (spec) => post("/api/plan", { spec }),
  exportPdf: (spec) => post("/api/export", { spec }),
  job: () => call("/api/job"),
  cancel: async () => {
    await post("/api/cancel");
  },
  pickFolder: (initial) => post("/api/pick-folder", { initial: initial ?? null }),
  reveal: async (path) => {
    await post("/api/reveal", { path });
  },
  shutdown: async () => {
    await post("/api/shutdown");
  },
};
