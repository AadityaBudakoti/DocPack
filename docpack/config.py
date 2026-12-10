"""Paths and safety limits."""

from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "DocPack"

MAX_PAGES_PER_FILE = 5000
MAX_IMAGE_PIXELS = 180_000_000          # a 180-megapixel image is already a huge scan
MAX_RENDER_PIXELS = 40_000_000          # per page, for checks (A0 at ~150 DPI)
WORKER_TIMEOUT_SEC = 120                # per task; a hung parser is killed
THUMB_WIDTH = 220
THUMB_CACHE_BYTES = 192 * 1024 * 1024
FREE_SPACE_FACTOR = 2.5                 # need 2.5x the estimated output free before starting


def data_dir() -> Path:
    override = os.environ.get("DOCPACK_DATA_DIR")
    if override:
        base = Path(override)
    elif os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / APP_NAME
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "docpack"
    base.mkdir(parents=True, exist_ok=True)
    return base
MAX_REENCODE_PIXELS = 60_000_000  # Phase 2: images bigger than this are left as they are
