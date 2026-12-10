"""Images as PDF pages, losslessly.

JPEGs are embedded byte-for-byte (DCTDecode passthrough) with camera rotation applied through
the page's /Rotate. Everything else is decoded once and stored losslessly (Flate), with alpha
as a soft mask and the ICC profile kept.
"""

from __future__ import annotations

import hashlib
import zlib
from dataclasses import dataclass
from typing import Any

from docpack.config import MAX_IMAGE_PIXELS
from docpack.fsutil import long_path

A4 = (595.276, 841.89)
LETTER = (612.0, 792.0)
MARGIN = 18.0
EXIF_ORIENTATION = 0x0112


@dataclass
class ImageRef:
    """What the integrity check compares the embedded image against."""

    kind: str  # "jpeg-bytes" | "pixels"
    digest: str
    alpha_digest: str | None = None


def _open(path: str, frame: int):
    from PIL import Image

    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    if path.lower().endswith((".heic", ".heif")):
        try:
            import pillow_heif  # type: ignore[import-not-found]

            pillow_heif.register_heif_opener()
        except ImportError:
            pass
    im = Image.open(long_path(path))
    if frame:
        im.seek(frame)
    return im


def _pixels_digest(im: Any) -> str:
    # Gray and 1-bit are compared as RGB, so a lossless colour reduction (Phase 2) still matches.
    if im.mode in ("1", "L"):
        im = im.convert("RGB")
    h = hashlib.sha256()
    h.update(f"{im.mode}|{im.size[0]}x{im.size[1]}|".encode())
    h.update(im.tobytes())
    return h.hexdigest()


def normalized_image(path: str, frame: int):
    """The image exactly as DocPack stores it when not passing JPEG bytes through:
    camera orientation applied, converted to a PDF-friendly mode. Returns (color, alpha|None)."""
    from PIL import ImageOps

    with _open(path, frame) as src:
        src.load()
        im = ImageOps.exif_transpose(src) if frame == 0 else src.copy()
    alpha = None
    mode = im.mode
    if mode == "P":
        im = im.convert("RGBA" if "transparency" in im.info else "RGB")
        mode = im.mode
    if mode in ("RGBA", "LA", "PA"):
        alpha = im.getchannel("A")
        im = im.convert("RGB" if mode != "LA" else "L")
    elif mode in ("I;16", "I;16B", "I;16L", "I", "F"):
        im = im.convert("L")
    elif mode not in ("1", "L", "RGB", "CMYK"):
        im = im.convert("RGB")
    if alpha is not None and alpha.getextrema() == (255, 255):
        alpha = None  # fully opaque: no mask needed
    return im, alpha


def jpeg_passthrough_ok(path: str, frame: int) -> tuple[bool, int]:
    """(can embed the JPEG bytes as-is, extra rotation for the page)."""
    im = _open(path, frame)
    try:
        if im.format != "JPEG" or frame != 0:
            return False, 0
        orient = im.getexif().get(EXIF_ORIENTATION, 1)
        if orient not in (1, 3, 6, 8) or im.mode not in ("RGB", "L"):
            return False, 0  # mirrored, CMYK/Adobe-inverted etc. → decode losslessly instead
        return True, {1: 0, 3: 180, 6: 90, 8: 270}[orient]
    finally:
        im.close()


def image_ref(path: str, frame: int) -> ImageRef:
    ok, _ = jpeg_passthrough_ok(path, frame)
    if ok:
        with open(long_path(path), "rb") as f:
            return ImageRef("jpeg-bytes", hashlib.sha256(f.read()).hexdigest())
    im, alpha = normalized_image(path, frame)
    return ImageRef("pixels", _pixels_digest(im), _pixels_digest(alpha) if alpha is not None else None)


def _dpi(path: str, frame: int) -> float:
    with _open(path, frame) as im:
        dpi = im.info.get("dpi", (0, 0))[0] or 0
    try:
        dpi = float(dpi)
    except (TypeError, ValueError):
        dpi = 0.0
    return dpi if 30 <= dpi <= 1200 else 96.0


def add_image_page(pdf: Any, path: str, frame: int, page_mode: str) -> Any:
    """Append a page showing the image. Returns the new page."""
    import pikepdf
    from pikepdf import Dictionary, Name

    ok, rotate = jpeg_passthrough_ok(path, frame)
    if ok:
        with _open(path, frame) as im:
            w, h = im.size
            gray = im.mode == "L"
            icc = im.info.get("icc_profile")
        with open(long_path(path), "rb") as f:
            raw = f.read()
        xobj = pikepdf.Stream(pdf, raw)
        xobj.Filter = Name.DCTDecode
        xobj.ColorSpace = Name.DeviceGray if gray else Name.DeviceRGB
        xobj.BitsPerComponent = 8
    else:
        rotate = 0
        im, alpha = normalized_image(path, frame)
        w, h = im.size
        icc = im.info.get("icc_profile")
        if im.mode == "1":
            data, bpc, cs = im.tobytes(), 1, Name.DeviceGray
        else:
            data, bpc = im.tobytes(), 8
            cs = {"L": Name.DeviceGray, "RGB": Name.DeviceRGB, "CMYK": Name.DeviceCMYK}[im.mode]
        xobj = pikepdf.Stream(pdf, zlib.compress(data, 9))
        xobj.Filter = Name.FlateDecode
        xobj.ColorSpace = cs
        xobj.BitsPerComponent = bpc
        if alpha is not None:
            sm = pikepdf.Stream(pdf, zlib.compress(alpha.tobytes(), 9))
            sm.Type, sm.Subtype = Name.XObject, Name.Image
            sm.Width, sm.Height = w, h
            sm.ColorSpace, sm.BitsPerComponent, sm.Filter = Name.DeviceGray, 8, Name.FlateDecode
            xobj.SMask = sm
    xobj.Type, xobj.Subtype = Name.XObject, Name.Image
    xobj.Width, xobj.Height = w, h
    n = {"/DeviceGray": 1, "/DeviceRGB": 3, "/DeviceCMYK": 4}[str(xobj.ColorSpace)]
    icc_space = {b"GRAY": 1, b"RGB ": 3, b"CMYK": 4}.get(icc[16:20]) if icc and len(icc) > 20 else None
    if icc and int(xobj.BitsPerComponent) != 1 and icc_space == n:
        prof = pikepdf.Stream(pdf, icc)
        prof.N = n
        prof.Alternate = xobj.ColorSpace
        xobj.ColorSpace = pikepdf.Array([Name.ICCBased, pdf.make_indirect(prof)])

    # Page box in the image's own (unrotated) orientation; /Rotate turns it for display.
    if page_mode == "image":
        dpi = _dpi(path, frame)
        pw, ph = w * 72.0 / dpi, h * 72.0 / dpi
        x, y, dw, dh = 0.0, 0.0, pw, ph
    else:
        base = LETTER if page_mode == "letter" else A4
        pw, ph = (base[1], base[0]) if w > h else base
        scale = min((pw - 2 * MARGIN) / w, (ph - 2 * MARGIN) / h)
        dw, dh = w * scale, h * scale
        x, y = (pw - dw) / 2, (ph - dh) / 2
    page = pdf.add_blank_page(page_size=(round(pw, 3), round(ph, 3)))
    page.Resources = Dictionary(XObject=Dictionary(Im0=pdf.make_indirect(xobj)))
    page.Contents = pdf.make_stream(f"q {dw:.4f} 0 0 {dh:.4f} {x:.4f} {y:.4f} cm /Im0 Do Q".encode())
    if rotate:
        page.Rotate = rotate
    return page


def embedded_image_digest(pdf_page: Any) -> ImageRef | None:
    """Read back the single image DocPack placed on a page."""
    import pikepdf

    xobjs = pdf_page.Resources.get("/XObject") if pdf_page.get("/Resources") is not None else None
    if xobjs is None or "/Im0" not in xobjs:
        return None
    x = xobjs["/Im0"]
    if x.get("/Filter") == pikepdf.Name.DCTDecode:
        return ImageRef("jpeg-bytes", hashlib.sha256(x.read_raw_bytes()).hexdigest())
    from PIL import Image

    data = x.read_bytes()
    w, h, bpc = int(x.Width), int(x.Height), int(x.BitsPerComponent)
    cs = x.ColorSpace
    if isinstance(cs, pikepdf.Array):
        cs = cs[1].get("/Alternate") or {1: pikepdf.Name.DeviceGray, 3: pikepdf.Name.DeviceRGB, 4: pikepdf.Name.DeviceCMYK}[int(cs[1].N)]
    mode = "1" if bpc == 1 else {"/DeviceGray": "L", "/DeviceRGB": "RGB", "/DeviceCMYK": "CMYK"}[str(cs)]
    im = Image.frombytes(mode, (w, h), data)
    alpha_digest = None
    sm = x.get("/SMask")
    if sm is not None:
        alpha_digest = _pixels_digest(Image.frombytes("L", (w, h), sm.read_bytes()))
    return ImageRef("pixels", _pixels_digest(im), alpha_digest)
