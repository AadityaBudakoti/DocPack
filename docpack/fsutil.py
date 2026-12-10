"""File-system helpers: long paths, fingerprints, sanitized names, and the safe-output kit.

An output only ever appears under its real name through `promote`, which renames a verified
hidden temp file in the *same folder* (so the rename is atomic) and never replaces anything.
"""

from __future__ import annotations

import ctypes
import ctypes.util
import os
import re
import secrets
import shutil
import time
import unicodedata
from dataclasses import asdict, dataclass
from pathlib import Path

TEMP_RE = re.compile(r"^\.dp-[0-9a-f]{12}-[0-9a-f]{6}\.part$")
_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
_ILLEGAL = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
MAX_NAME = 180  # keeps room under MAX_PATH for most folders


def long_path(p: str | Path) -> str:
    s = str(p)
    if os.name != "nt" or s.startswith("\\\\?\\"):
        return s
    s = os.path.abspath(s)
    if s.startswith("\\\\"):
        return "\\\\?\\UNC\\" + s[2:]
    return "\\\\?\\" + s


@dataclass(frozen=True)
class Fingerprint:
    size: int
    mtime_ns: int
    file_id: str  # str: NTFS ids are unsigned 64-bit

    def to_dict(self) -> dict:
        return asdict(self)


def fingerprint(path: str | Path) -> Fingerprint:
    st = os.stat(long_path(path))
    return Fingerprint(int(st.st_size), int(st.st_mtime_ns), f"{st.st_dev}:{st.st_ino}")


def sanitize_name(name: str, fallback: str = "document") -> str:
    """A Windows-safe file name (no folder parts). Keeps Unicode, drops illegal characters."""
    name = unicodedata.normalize("NFC", name)
    name = _ILLEGAL.sub("_", name).strip().rstrip(". ")
    if not name:
        name = fallback
    stem, ext = os.path.splitext(name)
    if stem.upper().split(".")[0] in _RESERVED:
        stem += "_"
    if len(stem) + len(ext) > MAX_NAME:
        tag = secrets.token_hex(3)
        stem = stem[: MAX_NAME - len(ext) - 7].rstrip(". ") + "-" + tag
    return stem + ext


def numbered(name: str, n: int) -> str:
    stem, ext = os.path.splitext(name)
    return f"{stem} ({n}){ext}"


def free_name(folder: Path, name: str, also_taken: set[str] | None = None) -> str:
    """First of name, name (1), … not present in folder (case-insensitive) and not in also_taken."""
    try:
        existing = {n.lower() for n in os.listdir(long_path(folder))}
    except OSError:
        existing = set()
    taken = {t.lower() for t in (also_taken or set())}
    cand, n = name, 0
    while cand.lower() in existing or cand.lower() in taken:
        n += 1
        cand = numbered(name, n)
    return cand


# ---- safe output ----------------------------------------------------------------
_renameat2 = None
if os.name != "nt":  # pragma: no cover - platform specific
    try:
        _libc = ctypes.CDLL(ctypes.util.find_library("c") or "libc.so.6", use_errno=True)
        _renameat2 = getattr(_libc, "renameat2", None)
    except OSError:
        _renameat2 = None


def _rename_noreplace(src: str, dst: str) -> None:
    if os.name == "nt":
        os.rename(src, dst)  # MoveFileExW without REPLACE_EXISTING: fails if dst exists
        return
    if _renameat2 is not None:
        if _renameat2(-100, os.fsencode(src), -100, os.fsencode(dst), 1) == 0:
            return
        err = ctypes.get_errno()
        if err not in (22, 38, 95):
            raise OSError(err, os.strerror(err), dst)
    if os.path.lexists(dst):
        raise FileExistsError(17, "File exists", dst)
    os.rename(src, dst)


def temp_path(folder: Path, job_id: str) -> Path:
    return folder / f".dp-{job_id}-{secrets.token_hex(3)}.part"


def discard_temp(path: Path) -> None:
    """Delete one of DocPack's own temp files. Refuses any other name."""
    if not TEMP_RE.match(path.name):
        raise ValueError(f"Refusing to remove a file DocPack did not create: {path}")
    try:
        os.remove(long_path(path))
    except FileNotFoundError:
        pass


def promote(tmp: Path, folder: Path, name: str, taken: set[str] | None = None) -> Path:
    """Give a verified temp file its real name. Never overwrites: takes the next free name.

    Retries briefly when antivirus or the search indexer holds the file (Windows)."""
    base = name
    for n in range(0, 500):
        cand = base if n == 0 else numbered(base, n)
        if taken and cand.lower() in {t.lower() for t in taken}:
            continue
        dst = folder / cand
        delay = 0.05
        for attempt in range(10):
            try:
                _rename_noreplace(long_path(tmp), long_path(dst))
                return dst
            except FileExistsError:
                break
            except PermissionError as exc:
                if getattr(exc, "winerror", None) in (5, 32, 33) and attempt < 9:
                    time.sleep(delay)
                    delay = min(delay * 2, 2.0)
                    continue
                raise
    raise FileExistsError(17, "No free name for the output", str(folder / name))


def fsync_file(path: Path) -> None:
    # Windows' fsync (_commit) needs a writable handle; a read-only one gives EBADF.
    fd = os.open(long_path(path), os.O_RDWR | getattr(os, "O_BINARY", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def free_bytes(folder: Path) -> int:
    try:
        return shutil.disk_usage(long_path(folder)).free
    except OSError:
        return -1


def sweep_temps(folders: list[Path]) -> int:
    """Remove leftover `.dp-…part` files (from a crash) in folders DocPack has written to."""
    n = 0
    for folder in folders:
        try:
            names = os.listdir(long_path(folder))
        except OSError:
            continue
        for nm in names:
            if TEMP_RE.match(nm):
                try:
                    discard_temp(folder / nm)
                    n += 1
                except OSError:
                    pass
    return n
