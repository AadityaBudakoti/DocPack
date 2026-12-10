"""`python -m docpack` opens the workbench. Also: merge / split / info from a terminal."""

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
    for r in job["results"]:
        if r["status"] == "done":
            print(f"✓ {r['path']}  ({r['pages']} page{'s' if r['pages'] != 1 else ''}, verified)")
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


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="docpack", description="Offline PDF workbench. Every page verified, originals never touched.")
    ap.add_argument("--version", action="version", version=f"DocPack {__version__}")
    sub = ap.add_subparsers(dest="cmd")
    ui = sub.add_parser("ui", help="Open the workbench in your browser (default).")
    ui.add_argument("--no-browser", action="store_true")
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
    i = sub.add_parser("info", help="Show what DocPack sees in a file.")
    i.add_argument("file")
    for p in (m, sp, i):
        p.add_argument("--password", help="password for locked PDFs")
    for p in (m, sp):
        p.add_argument("--include-signed", action="store_true", help="allow changing digitally signed PDFs (removes the signature)")

    ns = ap.parse_args(argv)
    if ns.cmd in (None, "ui"):
        from docpack.server import serve

        return serve(open_browser=not getattr(ns, "no_browser", False), port=getattr(ns, "port", 0))

    from docpack.session import ExportError, Session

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
            session.start_export({"mode": "merge", "pages": pages, "include_signed": signed,
                                  "output": {"dir": os.path.dirname(out), "name": os.path.basename(out)}})
            return _report(_wait(session))
        if ns.cmd == "split":
            pages, signed = _load(session, [ns.file], ns.password, ns.include_signed)
            split = ({"by": "ranges", "ranges": ns.ranges, "per_range": ns.separate} if ns.ranges else
                     {"by": "every", "every": ns.every} if ns.every else
                     {"by": "single"} if ns.single else {"by": "bookmarks"})
            session.start_export({"mode": "split", "pages": pages, "split": split, "include_signed": signed,
                                  "output": {"dir": ns.dir} if ns.dir else {}})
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
