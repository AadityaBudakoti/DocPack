"""Opt-in local editor storage. Keep blob identifiers independent of filenames."""
import hashlib
import math
import json
import os
import re
import secrets
import threading
import time

from docpack.config import data_dir

LOCK = threading.Lock()
LIMIT = 96 * 1024 * 1024


def item(path):
    with path.open("rb") as f:
        meta = json.loads(f.readline(4096))
        if (not isinstance(meta,dict) or meta.get("id") != path.stem or
                meta.get("kind") not in ("session","signature","recent","template","recovery") or
                not isinstance(meta.get("title"),str) or
                type(meta.get("time")) not in (float,int) or not math.isfinite(meta["time"])):
            raise ValueError("Invalid library entry.")
        return meta


def library(op, opts, data):
    with LOCK:
        root = data_dir() / "editor"
        root.mkdir(exist_ok=True)
        key = opts.get("id") or secrets.token_hex(16)
        if not re.fullmatch("[a-f0-9]{32}", key):
            raise ValueError("Invalid entry.")
        path = root / (key + ".bin")
        if op == "load":
            with path.open("rb") as f:
                meta = json.loads(f.readline(4096))
                raw = f.read(LIMIT+1)
                if (not isinstance(meta,dict) or not raw or len(raw)>LIMIT or
                        meta.get("id") != key or ("sha256" in meta and
                        hashlib.sha256(raw).hexdigest() != meta["sha256"])):
                    raise ValueError("This saved copy is incomplete. Try a different snapshot.")
                return raw
        if op == "remove":
            path.unlink(missing_ok=True)
        elif op == "store":
            kind = opts["kind"]
            title = str(opts["title"]).strip()
            if kind not in ("session", "signature", "recovery", "template", "recent") or not 1 <= len(title) <= 240:
                raise ValueError("Choose a shorter name.")
            if not 0 < len(data) <= LIMIT:
                raise ValueError("Save a session smaller than 96 MB.")
            if not path.exists() and len(list(root.glob("*.bin"))) >= 100:
                raise ValueError("Remove an unused entry first.")
            meta = dict(id=key, kind=kind, title=title, time=time.time(), sha256=hashlib.sha256(data).hexdigest())
            tmp = root / (secrets.token_hex(16)+".tmp")
            try:
                with tmp.open("xb") as f:
                    f.write(json.dumps(meta).encode()+b"\n")
                    f.write(data)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, path)
            finally:
                tmp.unlink(missing_ok=True)
        elif op != "list":
            raise ValueError("Unknown library action.")
        entries = []
        for path in root.glob("*.bin"):
            try:
                entry = item(path)
                entry.pop("sha256",None)
                entries.append(entry)
            except (OSError, ValueError, OverflowError, RecursionError):
                if re.fullmatch("[a-f0-9]{32}",path.stem):
                    entries.append(dict(id=path.stem,kind="session",title="Unreadable saved copy",time=0))
        return json.dumps(sorted(entries, key=lambda v: -v["time"])).encode()
