"""The workbench session: added files, thumbnails, and export jobs. Shared by the UI server
and the CLI. Passwords live only in this process's memory."""

from __future__ import annotations

import json
import os
import secrets
import shutil
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

from docpack import visual, assemble, finish, guard, inspect, render
from docpack.config import FREE_SPACE_FACTOR, THUMB_CACHE_BYTES, THUMB_WIDTH, data_dir
from docpack.fsutil import (
    Fingerprint,
    discard_temp,
    fingerprint,
    free_bytes,
    fsync_file,
    long_path,
    promote,
    sanitize_name,
    sweep_temps,
    temp_path,
)
from docpack.ranges import RangeError, parse_ranges
from docpack.workers import WorkerFailed, WorkerPool

CHECK_CHUNK = 8
NOT_LOCKED_MARK = "this copy isn't password-protected"
DEFAULT_OPTIONS: dict[str, Any] = {"compress": True, "scrub": {"info": True, "attachments": False, "scripts": True}, "lock": None}
BLOCKING_FLAGS = {"xfa": "It uses XFA forms, which can't be merged or split. Open it in Adobe Reader and print it to PDF first.",
                  "portfolio": "It's a PDF portfolio (a bundle of files), not a normal document."}


class ExportError(ValueError):
    pass


@dataclass
class Source:
    id: str
    path: str
    name: str
    size: int
    fp: Fingerprint
    info: dict[str, Any]
    password: str | None = None
    uploaded: bool = False  # dropped into the browser: a private copy, deleted when DocPack closes
    pw_group: int | None = None  # sources unlocked with the same password share a number (never the password)
    added: float = field(default_factory=time.time)

    @property
    def kind(self) -> str:
        return self.info.get("kind", "unknown")

    @property
    def flags(self) -> list[str]:
        return list(self.info.get("flags", []))

    def public(self) -> dict[str, Any]:
        i = self.info
        return {
            "id": self.id,
            "path": self.path,
            "name": self.name,
            "size": self.size,
            "kind": self.kind,
            "image_format": i.get("image_format"),
            "pages": i.get("pages", []),
            "flags": self.flags,
            "notes": i.get("notes", []),
            "error": i.get("error"),
            "needs_password": bool(i.get("needs_password")),
            "wrong_password": bool(i.get("wrong_password")),
            "blocked": next((BLOCKING_FLAGS[f] for f in self.flags if f in BLOCKING_FLAGS), None),
            "uploaded": self.uploaded,
            "pw_group": self.pw_group,
        }


class ThumbCache:
    def __init__(self, budget: int = THUMB_CACHE_BYTES) -> None:
        self.budget = budget
        self.used = 0
        self._d: OrderedDict[tuple, dict[str, Any]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: tuple) -> dict[str, Any] | None:
        with self._lock:
            v = self._d.get(key)
            if v is not None:
                self._d.move_to_end(key)
            return v

    def put(self, key: tuple, v: dict[str, Any]) -> None:
        with self._lock:
            if key in self._d:
                return
            self._d[key] = v
            self.used += len(v["png"])
            while self.used > self.budget and self._d:
                _, old = self._d.popitem(last=False)
                self.used -= len(old["png"])

    def drop_source(self, sid: str) -> None:
        with self._lock:
            for k in [k for k in self._d if k[0] == sid]:
                self.used -= len(self._d.pop(k)["png"])


@dataclass
class OutputPlan:
    name: str
    pages: list[dict[str, Any]]
    clean: bool = False


@dataclass
class Job:
    id: str
    status: str = "running"  # running | done | failed | cancelled
    stage: str = "starting"
    outputs_total: int = 0
    outputs_done: int = 0
    pages_total: int = 0
    pages_checked: int = 0
    current: str = ""
    results: list[dict[str, Any]] = field(default_factory=list)
    error: str | None = None
    started: float = field(default_factory=time.time)
    cancel: threading.Event = field(default_factory=threading.Event)

    preview: dict[str, Any] | None = None
    approved: threading.Event = field(default_factory=threading.Event)

    def public(self) -> dict[str, Any]:
        return {
            "preview": self.preview,
            "id": self.id,
            "status": self.status,
            "stage": self.stage,
            "outputs_total": self.outputs_total,
            "outputs_done": self.outputs_done,
            "pages_total": self.pages_total,
            "pages_checked": self.pages_checked,
            "current": self.current,
            "results": self.results,
            "error": self.error,
            "elapsed": round(time.time() - self.started, 1),
        }


class Session:
    def __init__(self, pool: WorkerPool | None = None, *, isolated=False) -> None:
        self.pool = pool or WorkerPool()
        self._pw_groups: dict[str, int] = {}
        self.sources: dict[str, Source] = {}
        self.thumbs = ThumbCache()
        self.job: Job | None = None
        self._lock = threading.Lock()
        self._dest_registry = data_dir() / "folders.json"
        self._scratch_name = "viewer-" + secrets.token_hex(16) if isolated else "session"
        self.scratch = data_dir() / self._scratch_name
        self.wipe_scratch()  # private copies from a previous run
        sweep_temps(self._known_folders())

    def wipe_scratch(self) -> None:
        """Delete DocPack's private copies of dropped files (its own folder only)."""
        if self.scratch.name == self._scratch_name and self.scratch.parent == data_dir():
            shutil.rmtree(long_path(self.scratch), ignore_errors=True)

    # ---- folders DocPack has written to (for cleaning up temp files after a crash) -----
    def _known_folders(self) -> list[Path]:
        try:
            return [Path(p) for p in json.loads(self._dest_registry.read_text(encoding="utf-8"))]
        except (OSError, ValueError):
            return []

    def _remember_folder(self, folder: Path) -> None:
        folders = {str(p) for p in self._known_folders()}
        if str(folder) not in folders:
            folders.add(str(folder))
            tmp = self._dest_registry.with_suffix("."+secrets.token_hex(6)+".tmp")
            tmp.write_text(json.dumps(sorted(folders)[-200:]), encoding="utf-8")
            os.replace(tmp, self._dest_registry)

    # ---- files ----------------------------------------------------------------------------
    def add(self, paths: list[str]) -> dict[str, Any]:
        added, skipped = [], []
        for raw in paths:
            p = os.path.abspath(raw.strip().strip('"'))
            if not os.path.isfile(long_path(p)):
                skipped.append({"path": p, "reason": "It isn't a file (or no longer exists)."})
                continue
            try:
                fp = fingerprint(p)
            except OSError as exc:
                skipped.append({"path": p, "reason": f"It can't be read ({exc.strerror or exc})."})
                continue
            dup = next((s for s in self.sources.values() if s.fp.file_id == fp.file_id), None)
            if dup is not None:
                skipped.append({"path": p, "reason": "Already added."})
                continue
            try:
                info = self.pool.run(inspect.inspect_file, p, None)
            except WorkerFailed as exc:
                info = {"error": str(exc)}
            src = Source(secrets.token_hex(5), p, os.path.basename(p), fp.size, fp, info)
            with self._lock:
                self.sources[src.id] = src
            added.append(src.public())
        return {"added": added, "skipped": skipped}

    def upload(self, name: str, stream: Any, length: int) -> dict[str, Any]:
        """A file dropped into the browser (browsers don't reveal its path): keep a private
        copy for this session only."""
        folder = self.scratch / secrets.token_hex(6)
        folder.mkdir(parents=True, exist_ok=True)
        dest = folder / sanitize_name(os.path.basename(name) or "dropped-file")
        remaining = length
        try:
            with open(long_path(dest), "xb") as f:
                while remaining > 0:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise ExportError("The upload was cut off.")
                    f.write(chunk)
                    remaining -= len(chunk)
            res = self.add([str(dest)])
        except Exception:
            shutil.rmtree(long_path(folder), ignore_errors=True)
            raise
        for a in res["added"]:
            self.sources[a["id"]].uploaded = True
            a["uploaded"] = True
            a["name"] = dest.name
        return res

    def unlock(self, sid: str, password: str) -> dict[str, Any]:
        src = self._src(sid)
        # Only a password needed to *open* the file counts for re-locking; an owner password
        # that merely allows rearranging pages of a freely-opening file does not.
        needed_to_open = bool(src.info.get("needs_password")) or src.pw_group is not None
        try:
            info = self.pool.run(inspect.inspect_file, src.path, password)
        except WorkerFailed as exc:
            info = {"error": str(exc)}
        if not info.get("needs_password"):
            src.password = password
            if password and needed_to_open:
                src.pw_group = self._pw_groups.setdefault(password, len(self._pw_groups))
        src.info = info
        self.thumbs.drop_source(sid)
        return src.public()

    def remove(self, sid: str) -> None:
        with self._lock:
            self.sources.pop(sid, None)
        self.thumbs.drop_source(sid)

    def clear(self) -> None:
        with self._lock:
            self.sources.clear()
        self.thumbs = ThumbCache()

    def _src(self, sid: str) -> Source:
        src = self.sources.get(sid)
        if src is None:
            raise ExportError("That file isn't on the workbench any more.")
        return src

    def thumbnail(self, sid: str, index: int, width: int = THUMB_WIDTH) -> dict[str, Any]:
        src = self._src(sid)
        key = (sid, index, width)
        hit = self.thumbs.get(key)
        if hit is not None:
            return hit
        res = self.pool.run(render.thumbnail, src.path, src.kind, src.password, index, width, timeout=45)
        self.thumbs.put(key, res)
        return res

    def bookmarks(self, sid: str) -> list[tuple[str, int]]:
        src = self._src(sid)
        if src.kind != "pdf":
            return []
        return self.pool.run(render.outline_level1, src.path, src.password)

    # ---- planning ---------------------------------------------------------------------------
    def _validate_pages(self, pages: list[dict[str, Any]], include_signed: set[str]) -> None:
        if not pages:
            raise ExportError("There are no pages to export.")
        for it in pages:
            src = self._src(it["src"])
            i = src.info
            if i.get("error"):
                raise ExportError(f"{src.name}: {i['error']}")
            if i.get("needs_password"):
                raise ExportError(f"{src.name} is locked. Enter its password first.")
            for f in src.flags:
                if f in BLOCKING_FLAGS:
                    raise ExportError(f"{src.name}: {BLOCKING_FLAGS[f]}")
            if "assembly_restricted" in src.flags:
                raise ExportError(f"{src.name}'s owner doesn't allow its pages to be rearranged. Enter the owner password to continue.")
            if "signed" in src.flags and src.id not in include_signed:
                raise ExportError(f"{src.name} is digitally signed. Choose Skip, or Include anyway (the signature will be removed).")
            n = len(i.get("pages", []))
            idx = int(it["index"])
            if not 0 <= idx < n:
                raise ExportError(f"{src.name} has no page {idx + 1}.")
            if int(it.get("rotate", 0)) % 90:
                raise ExportError("Pages can only be rotated in quarter turns.")

    def plan_outputs(self, spec: dict[str, Any]) -> list[OutputPlan]:
        pages = [{"src": p["src"], "index": int(p["index"]), "rotate": int(p.get("rotate", 0)) % 360} for p in spec.get("pages", [])]
        self._validate_pages(pages, set(spec.get("include_signed", [])))
        first = self._src(pages[0]["src"])
        stem = os.path.splitext(first.name)[0]
        today = date.today().isoformat()
        out_name = (spec.get("output") or {}).get("name")
        mode = spec.get("mode", "merge")
        marks = (spec.get("options") or {}).get("marks")
        if marks:
            visual.validate(marks, len(pages))
            if mode != "clean":
                raise ExportError("Use Clean up to export redactions on the original page order.")
        if mode == "clean":
            n = len(first.info.get("pages", []))
            if first.kind != "pdf" or pages != [{"src": first.id, "index": i, "rotate": 0} for i in range(n)]:
                raise ExportError("Clean up works on one PDF with its pages unchanged. Use Merge to save your changes.")
            o = self.options(spec)
            if not (marks or o["limit"] or o["ocr"] or o["compress"] or o["info"] or o["attachments"] or o["scripts"] or (spec.get("options") or {}).get("lock")):
                raise ExportError("Turn on at least one option to clean up.")
            return [OutputPlan(sanitize_name(_pdf(out_name or f"{stem}_clean.pdf")), pages, clean=True)]
        if mode == "merge":
            many = len({p["src"] for p in pages}) > 1
            name = out_name or f"{stem}_{'merged' if many else 'edited'}_{today}.pdf"
            return [OutputPlan(sanitize_name(_pdf(name)), pages)]
        split = spec.get("split") or {}
        by = split.get("by", "ranges")
        n = len(pages)
        if by == "ranges":
            try:
                parsed = parse_ranges(split.get("ranges", ""), n)
            except RangeError as exc:
                raise ExportError(str(exc)) from exc
            if split.get("per_range"):
                outs = []
                for item in parsed.items:
                    a, b = item[0] + 1, item[-1] + 1
                    label = f"p{a:03d}" if a == b else f"p{a:03d}-{b:03d}"
                    outs.append(OutputPlan(sanitize_name(f"{stem}_{label}.pdf"), [pages[i] for i in item]))
                return outs
            return [OutputPlan(sanitize_name(_pdf(out_name or f"{stem}_extract_{today}.pdf")), [pages[i] for i in parsed.pages])]
        if by == "every":
            k = int(split.get("every", 0))
            if k < 1:
                raise ExportError("Choose how many pages go in each file.")
            return [OutputPlan(sanitize_name(f"{stem}_part_{j // k + 1:03d}.pdf"), pages[j : j + k]) for j in range(0, n, k)]
        if by == "single":
            return [OutputPlan(sanitize_name(f"{stem}_page_{j + 1:03d}.pdf"), [pages[j]]) for j in range(n)]
        if by == "bookmarks":
            srcs = {p["src"] for p in pages}
            if len(srcs) != 1 or first.kind != "pdf":
                raise ExportError("Splitting by bookmarks works on one PDF at a time.")
            marks = self.bookmarks(first.id)
            pos = {p["index"]: j for j, p in reversed(list(enumerate(pages)))}  # first position of each source page
            starts: dict[int, list[str]] = {}
            for title, idx in marks:
                if idx in pos:
                    starts.setdefault(pos[idx], []).append(title)
            if not starts:
                raise ExportError("This PDF has no top-level bookmarks pointing at the pages on the workbench.")
            cuts = sorted(starts)
            outs = []
            if cuts[0] > 0 and split.get("front_matter", True):
                outs.append(OutputPlan("00_Front_Matter.pdf", pages[: cuts[0]]))
            for j, c in enumerate(cuts):
                end = cuts[j + 1] if j + 1 < len(cuts) else n
                title = " + ".join(starts[c])
                outs.append(OutputPlan(sanitize_name(f"{j + 1:02d}_{title}.pdf"), pages[c:end]))
            return outs
        raise ExportError("Unknown split option.")

    # ---- export ----------------------------------------------------------------------------
    def start_export(self, spec: dict[str, Any]) -> dict[str, Any]:
        if self.job is not None and self.job.status == "running":
            raise ExportError("An export is already running.")
        outputs = self.plan_outputs(spec)
        dest = (spec.get("output") or {}).get("dir") or self.default_folder(outputs[0].pages[0]["src"])
        folder = Path(dest)
        if not folder.is_dir():
            raise ExportError("The destination folder doesn't exist.")
        if not os.access(long_path(folder), os.W_OK):
            raise ExportError("DocPack can't write to that folder. Choose another one.")
        est = self._estimate(outputs)
        free = free_bytes(folder)
        if free >= 0 and free < est * FREE_SPACE_FACTOR:
            raise ExportError(f"Not enough free space in that folder (need about {_mb(est * FREE_SPACE_FACTOR)}, have {_mb(free)}).")
        options = self.options(spec)
        options["password"] = self.resolve_lock([p for o in outputs for p in o.pages], (spec.get("options") or {}).get("lock"))
        job = Job(secrets.token_hex(6), outputs_total=len(outputs), pages_total=sum(len(o.pages) for o in outputs))
        self.job = job
        threading.Thread(target=self._run, args=(job, outputs, folder, options), daemon=True, name="DocPack-export").start()
        return job.public()

    @staticmethod
    def options(spec: dict[str, Any]) -> dict[str, Any]:
        """The export's 'Before saving' options, with Phase 2 defaults (password resolved separately)."""
        raw = spec.get("options") or {}
        scrub = {**DEFAULT_OPTIONS["scrub"], **(raw.get("scrub") or {})}
        compress = bool(raw.get("compress", DEFAULT_OPTIONS["compress"]))
        out = {"ocr": bool(raw.get("ocr")), "compress": compress, "reencode": compress, "info": bool(scrub["info"]),
               "attachments": bool(scrub["attachments"]), "scripts": bool(scrub["scripts"]), "password": None}
        for k in ("image_page", "bookmarks"):  # Phase 1 page-building options pass through
            if k in raw:
                out[k] = raw[k]
        target = int(raw.get("target_kb") or 0)
        if target < 0 or target > 1000000:
            raise ExportError("Choose a limit between 1 and 1,000,000 KB.")
        out["limit"] = target * 1000
        out["review"] = raw.get("review", "refuse")
        out["marks"] = raw.get("marks", {})
        return out

    def resolve_lock(self, pages: list[dict[str, Any]], lock: dict[str, Any] | None) -> str | None:
        if not lock:
            return None
        if lock.get("same"):
            known = {self._src(sid).password for sid in {p["src"] for p in pages}} - {None, ""}
            if not known:
                raise ExportError("No locked file to copy a password from. Type one.")
            if len(known) > 1:
                raise ExportError("The locked files use different passwords. Type the password to use.")
            return known.pop()
        pw = lock.get("password")
        if not isinstance(pw, str) or not pw:
            raise ExportError("Type a password to lock the file.")
        return pw

    def default_folder(self, sid: str) -> str:
        """Next to the first file; Downloads for files dropped into the browser."""
        src = self._src(sid)
        if src.uploaded:
            from docpack.winshell import downloads_folder

            return downloads_folder()
        return os.path.dirname(src.path)

    def _estimate(self, outputs: list[OutputPlan]) -> int:
        total = 0
        for o in outputs:
            for p in o.pages:
                s = self._src(p["src"])
                total += s.size // max(1, len(s.info.get("pages", [1])))
        return total

    def _sources_for(self, pages: list[dict[str, Any]]) -> dict[str, Any]:
        out = {}
        for p in pages:
            s = self._src(p["src"])
            out[s.id] = {"path": s.path, "kind": s.kind, "name": s.name, "password": s.password, "flags": s.flags}
        return out

    def _check_unchanged(self, pages: list[dict[str, Any]]) -> None:
        for sid in {p["src"] for p in pages}:
            s = self._src(sid)
            try:
                now = fingerprint(s.path)
            except OSError:
                raise ExportError(f"{s.name} was moved or deleted while DocPack was working.") from None
            if now != s.fp:
                raise ExportError(f"{s.name} changed after you added it. Remove it and add it again.")

    def _run(self, job: Job, outputs: list[OutputPlan], folder: Path, options: dict[str, Any]) -> None:
        try:
            self._remember_folder(folder)
        except OSError:
            job.error = "Could not record the export folder. Check permissions and try again."
            job.status = "failed"
            job.stage = "done"
            return
        taken: set[str] = set()
        for out in outputs:
            if job.cancel.is_set():
                job.status = "cancelled"
                return
            job.current = out.name
            raw = temp_path(folder, job.id)
            tmp = temp_path(folder, job.id)
            rebuilt = temp_path(folder, job.id)
            result: dict[str, Any] = {"name": out.name, "pages": len(out.pages), "status": "failed", "problems": [], "notes": []}
            pw = options.get("password")
            try:
                self._check_unchanged(out.pages)
                sources = self._sources_for(out.pages)
                spec = {"pages": out.pages, "sources": sources, "options": options}
                job.stage = "building"
                plan = self.pool.run(assemble.build, spec, str(raw), timeout=1800)
                notes = [n for n in plan["notes"] if not (pw and NOT_LOCKED_MARK in n)]
                if options["info"]:
                    notes += [f"{v['name']} was PDF/A; removing hidden info means the copy is no longer PDF/A."
                              for v in sources.values() if "pdfa" in v["flags"]]
                fsync_file(raw)
                raw_size = os.path.getsize(long_path(raw))
                result["bytes_before"] = self._src(out.pages[0]["src"]).size if out.clean else raw_size
                fopts = {k: options[k] for k in ("ocr", "compress", "reencode", "info", "attachments", "scripts", "password")}
                if options["marks"]:
                    issues = self._check(job, raw, plan, sources, out, None)
                    if issues:
                        raise ExportError(issues[0])
                    plan["rebuilt"] = self.pool.run(visual.build, str(raw), str(rebuilt), options["marks"], timeout=1800)
                    plan["expected_widgets"] = 0
                    fopts.update(info=True, scripts=True, attachments=True, reencode=False)
                    notes.append("Redactions applied. All pages were flattened to remove hidden content.")
                    job.pages_checked -= len(out.pages)
                source = rebuilt if plan.get("rebuilt") else raw
                checked_before = job.pages_checked
                for attempt in (0, 1):
                    job.stage = "finishing"
                    timeout = 120 + (60 if fopts["ocr"] else 0.5) * len(out.pages)
                    fin = self.pool.run(finish.finish, str(source), str(tmp), fopts, timeout=timeout)
                    if not plan.get("rebuilt") and not fopts["ocr"] and fopts["compress"] and fin["bytes"] >= raw_size:
                        fopts = {**fopts, "compress": False, "reencode": False}
                        fin = self.pool.run(finish.finish, str(source), str(tmp), fopts, timeout=timeout)
                        fin["notes"].append("Already compact — size unchanged.")
                    elif not plan.get("rebuilt") and not fopts["ocr"] and fopts["compress"] and fin["bytes"] > raw_size * 0.99:
                        fin["notes"].append("Already compact — size barely changed.")
                    plan["finish"] = fin
                    fsync_file(tmp)
                    job.stage = "checking"
                    job.pages_checked = checked_before
                    problems = self._check(job, tmp, plan, sources, out, pw)
                    if problems and fopts["reencode"] and attempt == 0:
                        fopts = {**fopts, "reencode": False}
                        notes.append("Some images couldn't be re-packed safely, so they were left as they were.")
                        continue
                    break
                if not problems and options["limit"] and fin["bytes"] > options["limit"]:
                    if options["review"] not in ("preview", "allow"):
                        raise ExportError("Lossless export exceeds the limit. Use --allow-lossy to flatten pages and reduce quality.")
                    job.stage = "finishing"
                    fopts.update(reencode=False, info=True, scripts=True, attachments=True)
                    for dpi, quality in [(200, 90), (160, 80), (125, 68), (96, 55), (72, 40)]:
                        if job.cancel.is_set():
                            raise ExportError("Cancelled.")
                        checks = self.pool.run(visual.build, str(raw), str(rebuilt), options["marks"], dpi, quality, timeout=1800)
                        fin = self.pool.run(finish.finish, str(rebuilt), str(tmp), fopts, timeout=timeout)
                        if fin["bytes"] <= options["limit"]:
                            break
                    else:
                        raise ExportError("This file still exceeds the limit at the lowest quality. Try a larger limit or split the PDF.")
                    plan.update(rebuilt=checks, jpeg=True, expected_widgets=0, finish=fin)
                    job.pages_checked = checked_before
                    job.stage = "checking"
                    fsync_file(tmp)
                    problems = self._check(job, tmp, plan, sources, out, pw)
                    notes.append(f"Flattened pages at up to {dpi} dpi, JPEG quality {quality}.")
                    if not problems and options["review"] == "preview":
                        import base64
                        sample = self.pool.run(render.thumbnail, str(tmp), "pdf", pw, 0, 1100)
                        original = self.pool.run(render.thumbnail, str(raw), "pdf", None, 0, 1100)
                        job.approved = threading.Event()
                        job.preview = {"token": secrets.token_hex(12), "bytes": fin["bytes"],
                                       "before": result["bytes_before"],
                                       "original": base64.b64encode(original["png"]).decode("ascii"),
                                       "image": base64.b64encode(sample["png"]).decode("ascii")}
                        try:
                            deadline = time.monotonic() + 600
                            while not job.approved.wait(.2):
                                if job.cancel.is_set() or time.monotonic() > deadline:
                                    raise ExportError("Preview cancelled or expired.")
                        finally:
                            job.preview = None
                if job.cancel.is_set():
                    raise ExportError("Cancelled.")
                result["notes"] = notes + fin["notes"]
                if problems:
                    result["problems"] = problems[:10]
                    raise ExportError("It didn't pass the check, so it wasn't saved.")
                self._check_unchanged(out.pages)
                job.stage = "saving"
                final = promote(tmp, folder, out.name, taken)
                taken.add(final.name)
                result.update(status="done", path=str(final), name=final.name, bytes=os.path.getsize(long_path(final)),
                              locked=bool(pw))
            except (ExportError, WorkerFailed, OSError, ValueError) as exc:
                result["error"] = str(exc) if not isinstance(exc, OSError) else f"{exc.strerror or exc}"
                if job.cancel.is_set():
                    result["status"] = "cancelled"
            except Exception as exc:  # pragma: no cover - defensive: never leave a temp file
                result["error"] = f"Something went wrong: {exc}"
            finally:
                for t in (raw, tmp, rebuilt):
                    try:
                        discard_temp(t)
                    except (OSError, ValueError):
                        pass
            job.results.append(result)
            job.outputs_done += 1
            if result["status"] == "done":
                pass
            elif not job.cancel.is_set():
                job.pages_checked = sum(len(o.pages) for o in outputs[: job.outputs_done])
        job.stage = "done"
        if job.cancel.is_set():
            job.status = "cancelled"
        else:
            job.status = "done" if all(r["status"] == "done" for r in job.results) else "failed"

    def _check(self, job: Job, tmp: Path, plan: dict[str, Any], sources: dict[str, Any], out: OutputPlan,
               pw: str | None) -> list[str]:
        problems = self.pool.run(guard.structure_check, str(tmp), plan, pw)
        if problems:
            return problems
        n = len(out.pages)
        chunks = [(str(tmp), plan, sources, a, min(a + CHECK_CHUNK, n), pw) for a in range(0, n, CHECK_CHUNK)]
        for i in range(0, len(chunks), self.pool.size):
            if job.cancel.is_set():
                raise ExportError("Cancelled.")
            batch = chunks[i : i + self.pool.size]
            for found in self.pool.map(guard.check_pages, batch, timeout=600):
                problems += found
            job.pages_checked += sum(c[4] - c[3] for c in batch)
        return problems

    def cancel(self) -> None:
        if self.job is not None:
            self.job.cancel.set()

    def state(self) -> dict[str, Any]:
        return {"sources": [s.public() for s in self.sources.values()], "job": self.job.public() if self.job else None}


def _pdf(name: str) -> str:
    return name if name.lower().endswith(".pdf") else name + ".pdf"


def _mb(n: float) -> str:
    return f"{n / 1024 / 1024:,.0f} MB"
