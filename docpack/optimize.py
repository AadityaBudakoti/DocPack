"""Lossless size reduction (Phase 2, approach B).

- `dedupe_streams`: identical images, fonts and form XObjects are stored once.
- `reencode_images`: Flate/raw 8-bit images are re-packed with the PNG "optimum" predictor at
  level 9; DeviceRGB images whose pixels are all gray become DeviceGray, and gray images that are
  pure black/white become 1-bit. Every change keeps every pixel identical (the guard proves it).
  JPEG, JPEG 2000, JBIG2 and CCITT images are never touched.
"""

from __future__ import annotations

import hashlib
import io
import struct
import zlib
from typing import Any

import pikepdf
from pikepdf import Array, Dictionary, Name

from docpack.config import MAX_REENCODE_PIXELS

_FONT_FILE_HINTS = ("/Length1", "/Length2", "/Length3")
_FONT_FILE_SUBTYPES = {"/Type1C", "/CIDFontType0C", "/OpenType"}


# ---- dedupe ----------------------------------------------------------------------------------
def _is_shared_kind(obj: Any) -> bool:
    sub = obj.get("/Subtype")
    if sub in (Name.Image, Name.Form):
        return True
    if any(k in obj for k in _FONT_FILE_HINTS):
        return True
    return sub is not None and str(sub) in _FONT_FILE_SUBTYPES


def _canon(value: Any) -> str:
    if isinstance(value, pikepdf.Object) and value.is_indirect:
        return f"R{value.objgen}"
    if isinstance(value, Dictionary):
        return "{" + ",".join(f"{k}:{_canon(value[k])}" for k in sorted(value.keys())) + "}"
    if isinstance(value, Array):
        return "[" + ",".join(_canon(v) for v in value) + "]"
    return repr(value)


def _key(stream: pikepdf.Stream) -> str:
    h = hashlib.sha256(stream.read_raw_bytes())
    h.update("|".join(f"{k}:{_canon(stream[k])}" for k in sorted(stream.keys()) if k != "/Length").encode())
    return h.hexdigest()


def _redirect(container: Any, remap: dict[tuple[int, int], Any]) -> None:
    """Point every reference in `container` (and its direct children) at the canonical copy."""
    if isinstance(container, (Dictionary, pikepdf.Stream)):
        items = [(k, container[k]) for k in list(container.keys())]
        for k, v in items:
            if isinstance(v, pikepdf.Object) and v.is_indirect:
                if v.objgen in remap:
                    container[k] = remap[v.objgen]
            elif isinstance(v, (Dictionary, Array)):
                _redirect(v, remap)
    elif isinstance(container, Array):
        for i, v in enumerate(list(container)):
            if isinstance(v, pikepdf.Object) and v.is_indirect:
                if v.objgen in remap:
                    container[i] = remap[v.objgen]
            elif isinstance(v, (Dictionary, Array)):
                _redirect(v, remap)


def dedupe_streams(pdf: pikepdf.Pdf) -> int:
    """Store identical images, font files and form XObjects once. Returns streams redirected."""
    total = 0
    retired: set[tuple[int, int]] = set()  # orphans stay in pdf.objects until save
    for _ in range(3):  # repeat: deduping SMasks can make their parent images identical
        seen: dict[str, Any] = {}
        remap: dict[tuple[int, int], Any] = {}
        for obj in pdf.objects:
            if isinstance(obj, pikepdf.Stream) and obj.objgen not in retired and _is_shared_kind(obj):
                k = _key(obj)
                if k in seen:
                    remap[obj.objgen] = seen[k]
                else:
                    seen[k] = obj
        if not remap:
            break
        for obj in list(pdf.objects):
            if isinstance(obj, (Dictionary, Array, pikepdf.Stream)):
                _redirect(obj, remap)
        _redirect(pdf.trailer, remap)
        retired |= set(remap)
        total += len(remap)
    return total


# ---- image re-encoding -----------------------------------------------------------------------
def _png_idat(im: Any) -> bytes:
    """zlib(PNG-filtered rows) — exactly what PDF's FlateDecode + /Predictor 15 expects."""
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True, compress_level=9)
    data = buf.getvalue()
    pos, out = 8, []
    while pos < len(data):
        (n,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        if kind == b"IDAT":
            out.append(data[pos + 8 : pos + 8 + n])
        pos += 12 + n
    return b"".join(out)


def _colors(cs: Any) -> int | None:
    if cs == Name.DeviceRGB:
        return 3
    if cs == Name.DeviceGray:
        return 1
    if isinstance(cs, Array) and len(cs) == 2 and cs[0] == Name.ICCBased:
        n = int(cs[1].get("/N", 0))
        return n if n in (1, 3) else None
    return None


def _eligible(x: Any) -> bool:
    if "/Decode" in x or x.get("/ImageMask", False):
        return False
    if int(x.get("/BitsPerComponent", 0)) != 8:
        return False
    filt = x.get("/Filter")
    if isinstance(filt, Array):
        filt = filt[0] if len(filt) == 1 else Name.Unknown
    if filt not in (None, Name.FlateDecode):
        return False
    return _colors(x.get("/ColorSpace")) is not None


def reencode_images(pdf: pikepdf.Pdf, max_pixels: int = MAX_REENCODE_PIXELS) -> dict[str, int]:
    from PIL import Image

    stats = {"reencoded": 0, "gray": 0, "bilevel": 0, "skipped_large": 0, "bytes_saved": 0}
    images = [o for o in pdf.objects if isinstance(o, pikepdf.Stream) and o.get("/Subtype") == Name.Image]
    masks = {o.SMask.objgen for o in images if isinstance(o.get("/SMask"), pikepdf.Stream)}
    for x in images:
        if not _eligible(x):
            continue
        w, h = int(x.Width), int(x.Height)
        if w * h > max_pixels:
            stats["skipped_large"] += 1
            continue
        cs = x.ColorSpace
        colors = _colors(cs)
        try:
            data = x.read_bytes()
        except pikepdf.PdfError:
            continue
        if len(data) != w * h * colors:
            continue
        new_cs, kind = cs, None
        if colors == 3:
            im = Image.frombytes("RGB", (w, h), data)
            if cs == Name.DeviceRGB and x.objgen not in masks and data[0::3] == data[1::3] == data[2::3]:
                im, new_cs, colors, kind = im.getchannel("R"), Name.DeviceGray, 1, "gray"
        else:
            im = Image.frombytes("L", (w, h), data)
        bpc = 8
        if (
            colors == 1
            and x.objgen not in masks
            and (cs == Name.DeviceGray or new_cs == Name.DeviceGray)
            and not im.tobytes().translate(None, b"\x00\xff")
        ):
            im, bpc, kind = im.convert("1", dither=Image.Dither.NONE), 1, "bilevel"
        packed = _png_idat(im)
        old = len(x.read_raw_bytes())
        if len(packed) >= old:
            continue
        x.write(packed, filter=Name.FlateDecode,
                decode_parms=Dictionary(Predictor=15, Colors=colors, BitsPerComponent=bpc, Columns=w))
        x.ColorSpace = new_cs
        x.BitsPerComponent = bpc
        stats["reencoded"] += 1
        stats["bytes_saved"] += old - len(packed)
        if kind == "gray":
            stats["gray"] += 1
        elif kind == "bilevel":
            stats["bilevel"] += 1
    return stats
