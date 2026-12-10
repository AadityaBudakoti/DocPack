"""Page-range expressions: `1-4, 6, 9-15, 20-end`, `end`, `end-2`, descending `5-3`."""

from __future__ import annotations

import re
from dataclasses import dataclass

_NORMALIZE = str.maketrans({"，": ",", "；": ",", ";": ",", "–": "-", "—": "-", "－": "-", "‐": "-"})


class RangeError(ValueError):
    def __init__(self, message: str, position: int) -> None:
        super().__init__(message)
        self.position = position


@dataclass
class ParsedRanges:
    items: list[list[int]]  # 0-based page indexes, one list per comma item
    duplicates: list[int]   # 0-based pages that appear more than once

    @property
    def pages(self) -> list[int]:
        return [p for item in self.items for p in item]


_TOKEN = re.compile(r"\s*(end(?:\s*-\s*\d+)?|\d+)\s*")


def _page(tok: str, n: int, pos: int) -> int:
    tok = re.sub(r"\s+", "", tok.lower())
    if tok == "end":
        v = n
    elif tok.startswith("end-"):
        v = n - int(tok[4:])
    else:
        v = int(tok)
    if v < 1 or v > n:
        raise RangeError(f"Page {v} doesn't exist (this document has {n} page{'s' if n != 1 else ''}).", pos)
    return v


def parse_ranges(text: str, page_count: int) -> ParsedRanges:
    """Parse against a document of `page_count` pages. Raises RangeError with a position."""
    s = text.translate(_NORMALIZE)
    if not s.strip():
        raise RangeError("Type the pages you want, like 1-3, 5, 8-end.", 0)
    items: list[list[int]] = []
    pos = 0
    for raw in s.split(","):
        start = pos + (len(raw) - len(raw.lstrip()))
        part = raw.strip()
        pos += len(raw) + 1
        if not part:
            raise RangeError("There's an empty item between commas.", start)
        # split on a hyphen that isn't part of "end-N"
        m = re.fullmatch(r"(end(?:\s*-\s*\d+)?|\d+)(?:\s*-\s*(end(?:\s*-\s*\d+)?|\d+))?", part, re.IGNORECASE)
        if not m:
            raise RangeError(f"“{part}” isn't a page or a range.", start)
        a = _page(m.group(1), page_count, start)
        if m.group(2) is None:
            items.append([a - 1])
            continue
        b = _page(m.group(2), page_count, start)
        step = 1 if b >= a else -1
        items.append([p - 1 for p in range(a, b + step, step)])
    seen: set[int] = set()
    dups: list[int] = []
    for p in (p for it in items for p in it):
        if p in seen and p not in dups:
            dups.append(p)
        seen.add(p)
    return ParsedRanges(items, dups)
