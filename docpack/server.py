"""Local web server for the DocPack workbench.

Bound to 127.0.0.1 only. Every API call needs the per-session token in the X-DocPack-Token
header (never in a URL), and Host/Origin must be this server, so other sites and other
local programs can't drive it. One instance at a time.
"""

from __future__ import annotations

import json
import os
import secrets
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from docpack.config import data_dir
from docpack.ranges import RangeError, parse_ranges
from docpack.session import ExportError, Session
from docpack.winshell import downloads_folder, pick_files, pick_folder, reveal
from docpack.workers import WorkerFailed

STATIC_DIR = Path(__file__).resolve().parent / "static"
MAX_JSON = 4 * 1024 * 1024
MAX_UPLOAD = 2 * 1024 * 1024 * 1024


class AppContext:
    def __init__(self, session: Session, token: str, port: int = 0) -> None:
        self.session = session
        self.token = token
        self.port = port
        self.httpd: ThreadingHTTPServer | None = None


def _build_handler(ctx: AppContext) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _host_ok(self) -> bool:
            host = (self.headers.get("Host") or "").strip().lower()
            if host not in {f"127.0.0.1:{ctx.port}", f"localhost:{ctx.port}"}:
                return False
            origin = (self.headers.get("Origin") or "").strip().lower()
            return not origin or origin in {f"http://127.0.0.1:{ctx.port}", f"http://localhost:{ctx.port}"}

        def _token_ok(self) -> bool:
            tok = (self.headers.get("X-DocPack-Token") or "").strip()
            return bool(tok) and secrets.compare_digest(tok, ctx.token)

        def _send(self, status: int, body: bytes, ctype: str, extra: dict[str, str] | None = None) -> None:
            if status >= 400:
                self.close_connection = True
            self.send_response(status)
            if self.close_connection:
                self.send_header("Connection", "close")
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            try:
                self.end_headers()
                self.wfile.write(body)
            except ConnectionError:
                # A stopped workflow may have closed the response while a worker finished.
                self.close_connection = True

        def _json(self, status: int, data: Any) -> None:
            self._send(status, json.dumps(data).encode("utf-8"), "application/json; charset=utf-8")

        def _body(self) -> dict[str, Any] | None:
            try:
                n = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                return None
            if n <= 0:
                return {}
            if n > MAX_JSON:
                return None
            try:
                v = json.loads(self.rfile.read(n).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                return None
            return v if isinstance(v, dict) else None

        def _static(self, name: str, ctype: str) -> None:
            try:
                data = (STATIC_DIR / name).read_bytes()
            except OSError:
                self._json(HTTPStatus.NOT_FOUND, {"error": "The interface files are missing. Rebuild the UI (npm run build in ui/)."})
                return
            if name == "index.html":
                csp = (
                    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
                    "script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
                )
                self._send(HTTPStatus.OK, data.replace(b"__DOCPACK_TOKEN__", ctx.token.encode()), ctype, {"Content-Security-Policy": csp})
            else:
                self._send(HTTPStatus.OK, data, ctype)

        # ---- GET ------------------------------------------------------------------------------
        def do_GET(self) -> None:  # noqa: N802
            if not self._host_ok():
                self._json(HTTPStatus.FORBIDDEN, {"error": "Invalid Host or Origin."})
                return
            url = urllib.parse.urlparse(self.path)
            path, qs = url.path, urllib.parse.parse_qs(url.query)
            if path in ("/", "/index.html"):
                self._static("index.html", "text/html; charset=utf-8")
                return
            if path == "/manual":
                self._static("manual.html", "text/html; charset=utf-8")
                return
            if path == "/app.js":
                self._static("app.js", "application/javascript; charset=utf-8")
                return
            if path == "/app.css":
                self._static("app.css", "text/css; charset=utf-8")
                return
            if path == "/api/health":
                self._json(HTTPStatus.OK, {"ok": True, "app": "docpack", "pid": os.getpid()})
                return
            if not self._token_ok():
                self._json(HTTPStatus.FORBIDDEN, {"error": "Missing or invalid token."})
                return
            s = ctx.session
            try:
                if path == "/api/state":
                    st = s.state()
                    st["downloads"] = downloads_folder()
                    self._json(HTTPStatus.OK, st)
                elif path == "/api/thumb":
                    sid = qs.get("src", [""])[0]
                    page = int(qs.get("page", ["0"])[0])
                    width = max(48, min(1600, int(qs.get("w", ["220"])[0])))
                    t = s.thumbnail(sid, page, width)
                    self._send(HTTPStatus.OK, t["png"], "image/png", {"X-DocPack-Blank": str(t["blank"])})
                elif path == "/api/job":
                    self._json(HTTPStatus.OK, {"job": s.job.public() if s.job else None})
                elif path == "/api/bookmarks":
                    marks = s.bookmarks(qs.get("src", [""])[0])
                    self._json(HTTPStatus.OK, {"bookmarks": [{"title": t, "page": i} for t, i in marks]})
                else:
                    self._json(HTTPStatus.NOT_FOUND, {"error": "Not found."})
            except (ExportError, ValueError) as exc:
                self._json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            except WorkerFailed as exc:
                self._json(HTTPStatus.UNPROCESSABLE_ENTITY, {"error": str(exc)})

        # ---- POST ------------------------------------------------------------------------------
        def do_POST(self) -> None:  # noqa: N802
            if not self._host_ok() or not self._token_ok():
                self._json(HTTPStatus.FORBIDDEN, {"error": "Forbidden."})
                return
            url = urllib.parse.urlparse(self.path)
            path, qs = url.path, urllib.parse.parse_qs(url.query)
            s = ctx.session
            if path == "/api/workflows":
                from docpack.office_render import runtime
                from docpack.workflows import presets, ROUTES
                try:
                    body = self._body() or {}
                    saved = presets(body.get("action","list"), body.get("name",""), body.get("plan"))
                    self._json(HTTPStatus.OK, {"routes": ROUTES, "saved": saved, "office": bool(runtime())})
                except (ValueError, TypeError, OSError):
                    self._json(HTTPStatus.BAD_REQUEST, {"error": "Check the workflow name and steps. Names must be unique."})
                return
            if path == "/api/process":
                from docpack.workflows import execute, MAX_INPUT, MAX_RESULT
                try:
                    action = qs.get("action", ["run"])[0]
                    settings = json.loads(urllib.parse.unquote(self.headers.get("X-DocPack-Plan", "{}")))
                    length = int(self.headers.get("Content-Length", "0"))
                    limit = 2 * MAX_INPUT if action in ("compare", "edit") else MAX_RESULT if action in ("preview", "library") else MAX_INPUT
                    if not isinstance(settings, dict) or not 0 < length <= limit:
                        raise ValueError("Check the file size and workflow settings.")
                    data = self.rfile.read(length)
                    if len(data) != length:
                        raise ValueError("The file was not completely received.")
                    if action == "library":
                        from docpack.library import library
                        result = library(settings["op"], settings, data)
                    else:
                        result = s.pool.run(execute, action, data, settings, timeout=240)
                except (ValueError, WorkerFailed) as exc:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": str(exc)[:240]})
                except Exception:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": "Could not process the file. Check its type, protection and contents."})
                else:
                    self._send(HTTPStatus.OK, result, "application/octet-stream")
                return
            if path == "/api/convert":
                from docpack.convert import convert, MAX_INPUT
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if not 0 < length <= MAX_INPUT:
                        raise ValueError("Choose a file up to 64 MB.")
                    result = s.pool.run(convert, self.rfile.read(length),
                                        qs.get("from", [""])[0], qs.get("to", [""])[0])
                except (ValueError, WorkerFailed) as exc:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                except Exception:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": "Could not read this file. Check its format and password protection."})
                else:
                    self._send(HTTPStatus.OK, result, "application/octet-stream")
                return
            if path == "/api/upload":
                try:
                    n = int(self.headers.get("Content-Length") or "0")
                except ValueError:
                    n = 0
                if n <= 0 or n > MAX_UPLOAD:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": "That file is empty or too large to drop in. Use Add files instead."})
                    return
                try:
                    self._json(HTTPStatus.OK, s.upload(qs.get("name", ["dropped"])[0], self.rfile, n))
                except (ExportError, OSError) as exc:
                    self._json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            body = self._body()
            if body is None:
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid request."})
                return
            try:
                if path == "/api/add":
                    paths = body.get("paths") or []
                    if not isinstance(paths, list) or not all(isinstance(p, str) for p in paths):
                        raise ExportError("Expected a list of file paths.")
                    self._json(HTTPStatus.OK, s.add(paths))
                elif path == "/api/pick-files":
                    picked = pick_files(body.get("initial"))
                    self._json(HTTPStatus.OK, s.add(picked) if picked else {"added": [], "skipped": [], "cancelled": True})
                elif path == "/api/unlock":
                    self._json(HTTPStatus.OK, {"source": s.unlock(str(body.get("src", "")), str(body.get("password", "")))})
                elif path == "/api/remove":
                    s.remove(str(body.get("src", "")))
                    self._json(HTTPStatus.OK, {"ok": True})
                elif path == "/api/clear":
                    s.clear()
                    self._json(HTTPStatus.OK, {"ok": True})
                elif path == "/api/submissions":
                    from docpack.submissions import catalog
                    self._json(HTTPStatus.OK, catalog(body))
                elif path == "/api/find-pages":
                    from docpack.page_tools import find
                    pages = [dict(src=p["src"],index=int(p["index"]),rotate=int(p.get("rotate",0))%360)
                             for p in body.get("pages",[])]
                    for p in pages:
                        source = s._src(p["src"])
                        if not 0 <= p["index"] < len(source.info.get("pages",[])) or p["rotate"] % 90:
                            raise ExportError("Invalid page.")
                    s._check_unchanged(pages)
                    hits = s.pool.run(find,pages,s._sources_for(pages),body.get("query"),timeout=180)
                    self._json(HTTPStatus.OK, {"hits":hits})
                elif path == "/api/suggest":
                    from docpack.visual import suggest
                    src = s._src(body["src"])
                    index = int(body["index"])
                    if src.kind != "pdf" or not 0 <= index < len(src.info.get("pages", [])):
                        raise ExportError("Choose a PDF page.")
                    boxes = s.pool.run(suggest, src.path, src.password, index, str(body.get("query", ""))[:200])
                    self._json(HTTPStatus.OK, {"boxes": boxes})
                elif path == "/api/validate-ranges":
                    try:
                        r = parse_ranges(str(body.get("ranges", "")), int(body.get("pages", 0)))
                        self._json(HTTPStatus.OK, {"ok": True, "count": len(r.pages), "items": len(r.items), "duplicates": [d + 1 for d in r.duplicates]})
                    except RangeError as exc:
                        self._json(HTTPStatus.OK, {"ok": False, "error": str(exc), "position": exc.position})
                elif path == "/api/plan":
                    spec = body.get("spec") or {}
                    outs = s.plan_outputs(spec)
                    first = outs[0].pages[0]["src"]
                    self._json(HTTPStatus.OK, {"outputs": [{"name": o.name, "pages": len(o.pages)} for o in outs],
                                               "folder": (spec.get("output") or {}).get("dir") or s.default_folder(first)})
                elif path == "/api/export":
                    self._json(HTTPStatus.OK, {"job": s.start_export(body.get("spec") or {})})
                elif path == "/api/approve":
                    job = s.job
                    approval = job.approved if job else None
                    preview = job.preview if job else None
                    if not approval or not preview or body.get("token") != preview["token"]:
                        raise ExportError("That preview has expired.")
                    approval.set()
                    self._json(HTTPStatus.OK, {"ok": True})
                elif path == "/api/cancel":
                    s.cancel()
                    self._json(HTTPStatus.OK, {"ok": True})
                elif path == "/api/pick-folder":
                    self._json(HTTPStatus.OK, {"path": pick_folder(body.get("initial"))})
                elif path == "/api/reveal":
                    self._json(HTTPStatus.OK, {"ok": reveal(str(body.get("path", "")))})
                elif path == "/api/shutdown":
                    self._json(HTTPStatus.OK, {"ok": True})
                    if ctx.httpd is not None:
                        threading.Thread(target=ctx.httpd.shutdown, daemon=True).start()
                else:
                    self._json(HTTPStatus.NOT_FOUND, {"error": "Not found."})
            except ExportError as exc:
                self._json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            except WorkerFailed as exc:
                self._json(HTTPStatus.UNPROCESSABLE_ENTITY, {"error": str(exc)})
            except (TypeError, ValueError, KeyError, IndexError, AttributeError) as exc:
                self._json(HTTPStatus.BAD_REQUEST, {"error": f"Invalid request ({exc})."})

    return Handler


def create_server(session: Session | None = None, port: int = 0) -> tuple[ThreadingHTTPServer, AppContext]:
    ctx = AppContext(session or Session(), secrets.token_urlsafe(24), port)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), _build_handler(ctx))
    ctx.port = httpd.server_address[1]
    ctx.httpd = httpd
    return httpd, ctx


def _existing(lock: Path) -> int | None:
    try:
        data = json.loads(lock.read_text(encoding="utf-8"))
        port = int(data["port"])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.8) as r:
            if json.loads(r.read()).get("app") == "docpack":
                return port
    except (OSError, urllib.error.URLError, ValueError):
        return None
    return None


def _startup_guard(path):
    from contextlib import ExitStack
    stack = ExitStack()
    if os.name == "nt":
        import msvcrt
        handle = stack.enter_context(path.open("a+b"))
        handle.seek(0)
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        except OSError:
            stack.close()
            raise RuntimeError("Another DocPack window is starting. Try again in a moment.") from None
    return stack


def serve(open_browser: bool = True, port: int = 0, document: str | None = None) -> int:
    lock = data_dir() / "server.lock"
    with _startup_guard(lock.with_suffix(".startup")):
        running = None if document else _existing(lock)
        if running:
            url = f"http://127.0.0.1:{running}/"
            print(f"DocPack is already running at {url}")
            if open_browser:
                webbrowser.open(url)
            return 0
        httpd, ctx = create_server(session=Session(isolated=True) if document else None, port=port)
        if document:
            if Path(document).suffix.lower() != ".pdf" or not ctx.session.add([document])["added"]:
                ctx.session.pool.shutdown()
                httpd.server_close()
                print("Could not open this PDF. Try adding it from the workbench.")
                return 1
        else:
            lock.write_text(json.dumps({"pid": os.getpid(), "port": ctx.port}), encoding="utf-8")
    url = f"http://127.0.0.1:{ctx.port}/" + ("#view" if document else "")
    print(f"DocPack is running at {url}")
    print("Close this window (or press Ctrl+C) to stop it.")
    if open_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        ctx.session.cancel()
        httpd.server_close()
        ctx.session.pool.shutdown()
        ctx.session.wipe_scratch()
        try:
            if not document and json.loads(lock.read_text(encoding="utf-8")).get("pid") == os.getpid():
                lock.unlink()
        except (OSError, ValueError):
            pass
    return 0
