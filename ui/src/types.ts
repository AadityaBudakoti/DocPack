// Shapes returned by docpack/server.py.

export type SourceFlag =
  | "encrypted" | "assembly_restricted" | "repaired" | "mixed_sizes" | "xfa" | "signed" | "forms"
  | "tagged" | "bookmarks" | "page_labels" | "portfolio" | "active_content" | "attachments" | "pdfa" | "reencoded";

export interface PageInfo {
  w: number;
  h: number;
  rotate: number;
}

export interface Source {
  id: string;
  path: string;
  name: string;
  size: number;
  kind: "pdf" | "image" | "unknown";
  image_format?: string | null;
  pages: PageInfo[];
  flags: SourceFlag[];
  notes: string[];
  error: string | null;
  needs_password: boolean;
  wrong_password: boolean;
  blocked: string | null;
  uploaded: boolean;
}

export interface AddResult {
  added: Source[];
  skipped: { path: string; reason: string }[];
  cancelled?: boolean;
}

export interface OutputResult {
  name: string;
  pages: number;
  status: "done" | "failed" | "cancelled";
  path?: string;
  bytes?: number;
  problems: string[];
  notes: string[];
  error?: string;
}

export interface Job {
  id: string;
  status: "running" | "done" | "failed" | "cancelled";
  stage: "starting" | "building" | "checking" | "saving" | "done";
  outputs_total: number;
  outputs_done: number;
  pages_total: number;
  pages_checked: number;
  current: string;
  results: OutputResult[];
  error: string | null;
  elapsed: number;
}

export interface AppState {
  sources: Source[];
  job: Job | null;
  downloads: string;
}

export type SplitBy = "ranges" | "every" | "single" | "bookmarks";

export interface ExportSpec {
  mode: "merge" | "split";
  pages: { src: string; index: number; rotate: number }[];
  include_signed: string[];
  split?: { by: SplitBy; ranges?: string; per_range?: boolean; every?: number; front_matter?: boolean };
  output?: { dir?: string | null; name?: string | null };
  options?: { image_page: "a4" | "letter" | "image"; bookmarks: boolean };
}

export interface PlanPreview {
  outputs: { name: string; pages: number }[];
  folder: string;
}

export interface RangeCheck {
  ok: boolean;
  count?: number;
  items?: number;
  duplicates?: number[];
  error?: string;
  position?: number;
}
