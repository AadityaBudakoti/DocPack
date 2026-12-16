"""`python -m docpack` opens the workbench. Also: merge / split / clean / info from a terminal."""

from __future__ import annotations

import argparse
import os
import sys
import time

from docpack import __version__


def _wait(session) -> dict:
    last = ""
    while session.job and session.job.status == "running":
        j = session.job
        line = f"\r{j.stage:<9} {j.outputs_done}/{j.outputs_total} files · {j.pages_checked}/{j.pages_total} pages checked"
        if line != last:
            sys.stdout.write(line.ljust(70))
            sys.stdout.flush()
            last = line
        time.sleep(0.15)
    sys.stdout.write("\r" + " " * 70 + "\r")
    return session.job.public()


def _report(job: dict) -> int:
    if job.get("error"):
        print(job["error"])
    for r in job["results"]:
        if r["status"] == "done":
            size = ""
            if r.get("bytes_before"):
                size = f", {r['bytes_before'] / 1024:,.0f} KB → {r['bytes'] / 1024:,.0f} KB"
            lock = ", locked" if r.get("locked") else ""
            print(f"✓ {r['path']}  ({r['pages']} page{'s' if r['pages'] != 1 else ''}, verified{size}{lock})")
        else:
            print(f"✗ {r['name']}: {r.get('error')}")
            for p in r.get("problems", []):
                print(f"    {p}")
        for n in r.get("notes", []):
            print(f"    note: {n}")
    return 0 if job["status"] == "done" else 1


def _load(session, paths: list[str], password: str | None, include_signed: bool) -> list[dict]:
    res = session.add(paths)
    for s in res["skipped"]:
        print(f"skipped {s['path']}: {s['reason']}")
    pages = []
    signed = []
    for a in res["added"]:
        if a["needs_password"]:
            a = session.unlock(a["id"], password or "")
            if a["needs_password"]:
                print(f"{a['name']} is locked. Pass --password.")
                raise SystemExit(1)
        if a["error"] or a["blocked"]:
            print(f"{a['name']}: {a['error'] or a['blocked']}")
            raise SystemExit(1)
        if "signed" in a["flags"]:
            if not include_signed:
                print(f"{a['name']} is digitally signed; changing it removes the signature. Pass --include-signed to go ahead.")
                raise SystemExit(1)
            signed.append(a["id"])
        pages += [{"src": a["id"], "index": i} for i in range(len(a["pages"]))]
    return pages, signed  # type: ignore[return-value]


class _Mismatch(Exception):
    pass


def _out_password() -> str:
    """--lock: never a command-line argument (shell history). Env var for scripts, else prompt twice."""
    env = os.environ.get("DOCPACK_OUT_PASSWORD")
    if env:
        return env
    import getpass

    first = getpass.getpass("Password for the new file: ")
    if not first or first != getpass.getpass("Type it again: "):
        raise _Mismatch
    return first


def _options(ns) -> dict:
    return {
        "marks": getattr(ns, "marks", {}),
        "target_kb": ns.target_kb,
        "review": "allow" if ns.allow_lossy else "refuse",
        "ocr": ns.ocr,
        "compress": not ns.no_compress,
        "scrub": {"info": not ns.keep_info, "attachments": ns.remove_attachments, "scripts": not ns.keep_scripts},
        "lock": {"password": _out_password()} if ns.lock else None,
    }


def _safe_stdout() -> None:
    """Windows pipes and old consoles use cp1252: print ✓/→ as '?' rather than crash."""
    try:
        sys.stdout.reconfigure(errors="replace")  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        pass


def main(argv: list[str] | None = None) -> int:
    _safe_stdout()
    ap = argparse.ArgumentParser(prog="docpack", description="Offline PDF workbench. Every page verified, originals never touched.")
    ap.add_argument("--version", action="version", version=f"DocPack {__version__}")
    sub = ap.add_subparsers(dest="cmd")
    for name in ("prepare","check"):
        prep = sub.add_parser(name, help="Prepare or check a portal submission.")
        prep.add_argument("file")
        prep.add_argument("--preset")
        prep.add_argument("--format", choices=("pdf","jpg","png"),default="jpg")
        for field in ("min-kb","max-kb","width","height","max-pages"):
            prep.add_argument("--"+field,type=int,default=0)
        if name == "prepare":
            prep.add_argument("-d","--dir")
            for option in ("deskew","trim","shadow","ink","transparent","white","flatten"):
                prep.add_argument("--"+option,action="store_true")
    sub.add_parser("presets",help="List local submission presets.")
    conv = sub.add_parser("convert", help="Convert one file locally.")
    conv.add_argument("file")
    conv.add_argument("--to", required=True)
    conv.add_argument("-o", "--output")
    flow = sub.add_parser("workflow", help="Run a conversion or PDF operation on a file or folder.")
    flow.add_argument("source")
    flow.add_argument("--from", dest="kind", help="input type for a folder")
    flow.add_argument("--steps", default="", help="comma-separated outputs, for example docx,md,pdf")
    flow.add_argument("--preset", help="name of a saved workflow")
    flow.add_argument("--numbers", action="store_true")
    flow.add_argument("--start", type=int, default=1)
    flow.add_argument("--watermark", default="")
    flow.add_argument("--recursive", action="store_true")
    flow.add_argument("--template", default="classic", choices=("classic","navy","paper"))
    flow.add_argument("-d", "--dir", required=True)
    for action in ("inspect", "compare"):
        command = sub.add_parser(action, help="Print a read-only PDF report as JSON.")
        command.add_argument("file")
        if action == "compare":
            command.add_argument("other")
    ui = sub.add_parser("ui", help="Open the workbench in your browser (default).")
    ui.add_argument("--no-browser", action="store_true")
    ui.add_argument("--open", dest="document", help="Open a local PDF in its own viewer.")
    ui.add_argument("--port", type=int, default=0)
    m = sub.add_parser("merge", help="Merge PDFs and images, in the order given.")
    m.add_argument("files", nargs="+")
    m.add_argument("-o", "--output", required=True, help="Output file (never overwritten: a number is added if taken).")
    sp = sub.add_parser("split", help="Split a PDF.")
    sp.add_argument("file")
    g = sp.add_mutually_exclusive_group(required=True)
    g.add_argument("--ranges", help='e.g. "1-3, 5, 8-end"')
    g.add_argument("--every", type=int, help="pages per file")
    g.add_argument("--single", action="store_true", help="one file per page")
    g.add_argument("--bookmarks", action="store_true", help="one file per top-level bookmark")
    sp.add_argument("--separate", action="store_true", help="with --ranges: one file per range")
    sp.add_argument("-d", "--dir", help="output folder (default: next to the file)")
    c = sub.add_parser("clean", help="Make a PDF smaller, remove hidden info and/or lock it (pages unchanged).")
    c.add_argument("file")
    c.add_argument("--redactions", help="JSON file of page rectangles, indexed from zero")
    c.add_argument("-o", "--output", help="Output file (default: NAME_clean.pdf next to the file).")
    i = sub.add_parser("info", help="Show what DocPack sees in a file.")
    i.add_argument("file")
    for p in (m, sp, c, i):
        p.add_argument("--password", help="password for locked PDFs")
    for p in (m, sp, c):
        p.add_argument("--include-signed", action="store_true", help="allow changing digitally signed PDFs (removes the signature)")
        p.add_argument("--target-kb", type=int, help="maximum size per output, in decimal KB")
        p.add_argument("--allow-lossy", action="store_true", help="allow image-only copies if lossless export exceeds the limit")
        p.add_argument("--ocr", action="store_true", help="recognize English and Hindi on scanned pages")
        p.add_argument("--no-compress", action="store_true", help="don't make the file smaller")
        p.add_argument("--keep-info", action="store_true", help="keep author, software, dates and other hidden info")
        p.add_argument("--remove-attachments", action="store_true", help="remove embedded attachments")
        p.add_argument("--keep-scripts", action="store_true", help="keep scripts and automatic actions")
        p.add_argument("--lock", action="store_true",
                       help="lock the new file with AES-256 (asks for the password, or reads DOCPACK_OUT_PASSWORD)")

    ns = ap.parse_args(argv)
    if getattr(ns, "redactions", None):
        import json
        from pathlib import Path
        try:
            ns.marks = json.loads(Path(ns.redactions).read_text(encoding="utf-8"))
            if not isinstance(ns.marks, dict) or not ns.marks:
                ap.error("Supply at least one redaction.")
        except (OSError, ValueError) as exc:
            ap.error(str(exc))
    if ns.cmd in ("check","prepare","presets"):
        import json
        from pathlib import Path
        from docpack import submissions as subm, workflows as wf
        from docpack.workers import WorkerPool
        pool = WorkerPool()
        try:
            spec = subm.catalog({})
            presets = {**spec["presets"], **spec["saved"]}
            if ns.cmd == "presets":
                print("\n".join(name + (f"  (past application window, closed {r['until']})" if r.get("expired") else "")
                                for name, r in presets.items()))
                return 0
            if ns.preset and ns.preset not in presets:
                raise ValueError("Unknown preset. Run docpack presets to see the available names.")
            rules = presets.get(ns.preset) or subm.custom(dict(format=ns.format, kind="document",
                minKB=ns.min_kb, maxKB=ns.max_kb, width=ns.width,height=ns.height,maxPages=ns.max_pages))
            settings = dict(rules=rules,preset=ns.preset)
            path = Path(ns.file)
            if not 0 < path.stat().st_size <= wf.MAX_INPUT:
                raise ValueError("Choose a nonempty file up to 64 MB.")
            data = path.read_bytes()
            if ns.cmd == "check":
                report = json.loads(pool.run(wf.execute,"readiness",data,settings))
                print(json.dumps(report,indent=2))
                return int(bool(report["issues"]))
            settings.update({k:vars(ns)[k] for k in ("deskew","shadow","trim","white","ink","transparent","flatten")})
            result = pool.run(wf.execute,"prepare",data,settings,timeout=240)
            print(wf.save_result(Path(ns.dir) if ns.dir else path.parent,path.stem+"_prepared."+rules["format"],result))
            return 0
        except Exception as exc:
            print(f"Preparation failed: {exc}")
            return 1
        finally:
            pool.shutdown()
    if ns.cmd in ("workflow", "inspect", "compare"):
        from pathlib import Path
        from docpack import workflows as wf
        from docpack.workers import WorkerPool
        pool = WorkerPool()
        try:
            if ns.cmd != "workflow":
                files = [Path(ns.file)] + ([Path(ns.other)] if ns.cmd == "compare" else [])
                if any(f.stat().st_size > wf.MAX_INPUT for f in files):
                    raise ValueError("Choose files up to 64 MB each.")
                parts = [f.read_bytes() for f in files]
                print(pool.run(wf.execute, ns.cmd, b"".join(parts), {"split":len(parts[0])}).decode())
                return 0
            src, dest = Path(ns.source), Path(ns.dir)
            plan = wf.presets()[ns.preset] if ns.preset else dict(source=ns.kind or wf.extension(src.name),
                    steps=ns.steps.split(",") if ns.steps else [], numbers=ns.numbers,
                    watermark=ns.watermark, start=ns.start, template=ns.template)
            if src.is_dir():
                return wf.batch(pool, src, dest, plan, ns.recursive)
            if src.stat().st_size > wf.MAX_INPUT or wf.extension(src.name) != plan["source"]:
                raise ValueError("Choose a matching file up to 64 MB.")
            result = pool.run(wf.process, src.read_bytes(), plan)
            print(wf.save_result(dest, src.stem+"."+wf.validate(plan), result))
            return 0
        except Exception as exc:
            print(f"Document operation failed: {exc}")
            return 1
        finally:
            pool.shutdown()
    if ns.cmd == "convert":
        from pathlib import Path
        from docpack.workflows import MAX_INPUT, ROUTES, process, save_result
        from docpack.workers import WorkerPool
        src = Path(ns.file)
        ext = src.suffix.lower()[1:]
        ext = "jpg" if ext == "jpeg" else ext
        target = ns.to.lower()
        if target not in ROUTES.get(ext, ()):
            ap.error("Unsupported conversion.")
        output = Path(ns.output) if ns.output else src.with_suffix("." + target)
        if output.suffix.lower() != "." + target:
            ap.error("Output extension must match --to.")
        pool = WorkerPool()
        try:
            if src.stat().st_size > MAX_INPUT:
                raise ValueError("Choose a file up to 64 MB.")
            result = pool.run(process, src.read_bytes(), dict(source=ext, steps=[target]))
            print(save_result(output.parent, output.name, result))
            return 0
        except Exception as exc:
            print(f"Conversion failed: {exc}")
            return 1
        finally:
            pool.shutdown()
    if ns.cmd in (None, "ui"):
        from docpack.server import serve

        return serve(open_browser=not getattr(ns, "no_browser", False), port=getattr(ns, "port", 0), document=getattr(ns, "document", None))

    from docpack.session import ExportError, Session

    try:
        options = _options(ns) if ns.cmd in ("merge", "split", "clean") else {}
    except _Mismatch:
        print("Passwords don't match.")
        return 2
    session = Session()
    try:
        if ns.cmd == "info":
            res = session.add([ns.file])
            if res["skipped"]:
                print(res["skipped"][0]["reason"])
                return 1
            a = res["added"][0]
            if a["needs_password"] and ns.password:
                a = session.unlock(a["id"], ns.password)
            print(f"{a['name']}: {a['kind']}, {len(a['pages'])} page(s)")
            print("flags: " + (", ".join(a["flags"]) or "none"))
            for n in a["notes"]:
                print("note: " + n)
            if a["error"] or a["blocked"] or a["needs_password"]:
                print(a["error"] or a["blocked"] or "locked: pass --password")
            return 0
        if ns.cmd == "merge":
            pages, signed = _load(session, ns.files, ns.password, ns.include_signed)
            out = os.path.abspath(ns.output)
            session.start_export({"mode": "merge", "pages": pages, "include_signed": signed, "options": options,
                                  "output": {"dir": os.path.dirname(out), "name": os.path.basename(out)}})
            return _report(_wait(session))
        if ns.cmd == "split":
            pages, signed = _load(session, [ns.file], ns.password, ns.include_signed)
            split = ({"by": "ranges", "ranges": ns.ranges, "per_range": ns.separate} if ns.ranges else
                     {"by": "every", "every": ns.every} if ns.every else
                     {"by": "single"} if ns.single else {"by": "bookmarks"})
            session.start_export({"mode": "split", "pages": pages, "split": split, "include_signed": signed, "options": options,
                                  "output": {"dir": ns.dir} if ns.dir else {}})
            return _report(_wait(session))
        if ns.cmd == "clean":
            pages, signed = _load(session, [ns.file], ns.password, ns.include_signed)
            output = {}
            if ns.output:
                out = os.path.abspath(ns.output)
                output = {"dir": os.path.dirname(out), "name": os.path.basename(out)}
            session.start_export({"mode": "clean", "pages": pages, "include_signed": signed, "options": options, "output": output})
            return _report(_wait(session))
    except ExportError as exc:
        print(exc)
        return 1
    except KeyboardInterrupt:
        session.cancel()
        return 130
    finally:
        session.pool.shutdown()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
