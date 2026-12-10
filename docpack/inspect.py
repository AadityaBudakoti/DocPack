"""Preflight inspection of one input file. Runs inside a worker process.

Reads only. Returns a plain dict (it crosses a process boundary).
"""

from __future__ import annotations

import os
from typing import Any

from docpack.config import MAX_IMAGE_PIXELS, MAX_PAGES_PER_FILE
from docpack.fsutil import long_path

PDF_MAGIC = b"%PDF-"
IMAGE_MAGIC: list[tuple[bytes, int, str]] = [
    (b"\xff\xd8\xff", 0, "jpeg"),
    (b"\x89PNG\r\n\x1a\n", 0, "png"),
    (b"II*\x00", 0, "tiff"),
    (b"MM\x00*", 0, "tiff"),
    (b"GIF87a", 0, "gif"),
    (b"GIF89a", 0, "gif"),
    (b"BM", 0, "bmp"),
]


def sniff(path: str) -> str | None:
    """File type from its first bytes; the extension is ignored."""
    with open(long_path(path), "rb") as f:
        head = f.read(1024)
    for magic, off, kind in IMAGE_MAGIC:
        if head[off : off + len(magic)] == magic:
            return kind
    if PDF_MAGIC in head:  # the spec allows junk before %PDF- within the first 1 KB
        return "pdf"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"hevc", b"heim", b"heis"):
        return "heic"
    return None


def _effective_box(page: Any) -> tuple[float, float]:
    box = page.obj.get("/CropBox") or page.obj.get("/MediaBox") or page.mediabox
    x0, y0, x1, y1 = (float(v) for v in box)
    return abs(x1 - x0), abs(y1 - y0)


def _walk_fields(fields: Any, out: list[Any], depth: int = 0) -> None:
    if depth > 32 or fields is None:
        return
    for f in fields:
        out.append(f)
        kids = f.get("/Kids")
        if kids is not None:
            _walk_fields(kids, out, depth + 1)


def _field_type(f: Any) -> str | None:
    node, depth = f, 0
    while node is not None and depth < 32:
        ft = node.get("/FT")
        if ft is not None:
            return str(ft)
        node = node.get("/Parent")
        depth += 1
    return None


def inspect_pdf(path: str, password: str | None) -> dict[str, Any]:
    import pikepdf

    out: dict[str, Any] = {"kind": "pdf", "flags": [], "notes": []}
    try:
        pdf = pikepdf.open(long_path(path), password=password or "")
    except pikepdf.PasswordError:
        out["needs_password"] = True
        out["wrong_password"] = bool(password)
        out["flags"].append("encrypted")
        return out
    except pikepdf.PdfError as exc:
        out["error"] = f"This PDF is damaged beyond repair ({str(exc).splitlines()[0][:160]})."
        return out
    with pdf:
        warnings = list(pdf.get_warnings())
        if warnings:
            out["flags"].append("repaired")
            out["notes"].append("It was damaged; DocPack repaired it in memory. Check the pages look right.")
        if pdf.is_encrypted:
            out["flags"].append("encrypted")
            owner = bool(getattr(pdf, "owner_password_matched", False))
            if not pdf.allow.modify_assembly and not owner:
                out["flags"].append("assembly_restricted")
        n = len(pdf.pages)
        if n > MAX_PAGES_PER_FILE:
            out["error"] = f"It has {n:,} pages; DocPack's safe limit is {MAX_PAGES_PER_FILE:,}."
            return out
        if n == 0:
            out["error"] = "It has no pages."
            return out
        pages = []
        for p in pdf.pages:
            w, h = _effective_box(p)
            rot = int(p.obj.get("/Rotate", 0)) % 360
            pages.append({"w": round(w, 2), "h": round(h, 2), "rotate": rot})
        out["pages"] = pages
        sizes = {(round(p["w"]), round(p["h"])) if p["rotate"] % 180 == 0 else (round(p["h"]), round(p["w"])) for p in pages}
        if len(sizes) > 1:
            out["flags"].append("mixed_sizes")

        root = pdf.Root
        acro = root.get("/AcroForm")
        if acro is not None:
            if acro.get("/XFA") is not None:
                out["flags"].append("xfa")
            fields: list[Any] = []
            _walk_fields(acro.get("/Fields"), fields)
            sig = [f for f in fields if _field_type(f) == "/Sig" and f.get("/V") is not None]
            if sig:
                out["flags"].append("signed")
            if any(_field_type(f) not in (None, "/Sig") for f in fields):
                out["flags"].append("forms")
        perms = root.get("/Perms")
        if perms is not None and perms.get("/DocMDP") is not None and "signed" not in out["flags"]:
            out["flags"].append("signed")
        if root.get("/StructTreeRoot") is not None:
            out["flags"].append("tagged")
        if root.get("/Outlines") is not None and root.Outlines.get("/First") is not None:
            out["flags"].append("bookmarks")
        if root.get("/PageLabels") is not None:
            out["flags"].append("page_labels")
        if root.get("/Collection") is not None:
            out["flags"].append("portfolio")
        names = root.get("/Names")
        if root.get("/OpenAction") is not None or (names is not None and names.get("/JavaScript") is not None):
            out["flags"].append("active_content")
        if names is not None and names.get("/EmbeddedFiles") is not None:
            out["flags"].append("attachments")
        try:
            meta = pdf.open_metadata()
            if meta.pdfa_status:
                out["flags"].append("pdfa")
        except Exception:
            pass
    return out


def inspect_image(path: str, kind: str) -> dict[str, Any]:
    from PIL import Image

    out: dict[str, Any] = {"kind": "image", "image_format": kind, "flags": [], "notes": []}
    if kind == "heic":
        try:
            import pillow_heif  # type: ignore[import-not-found]

            pillow_heif.register_heif_opener()
        except ImportError:
            out["error"] = "HEIC photos need the optional pillow-heif package. Convert it to JPG, or install pillow-heif."
            return out
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with Image.open(long_path(path)) as im:
            w, h = im.size
            if w * h > MAX_IMAGE_PIXELS:
                raise Image.DecompressionBombError("too big")
            frames = getattr(im, "n_frames", 1)
            exif_rot = {3: 180, 6: 90, 8: 270}.get(im.getexif().get(0x0112, 1), 0)
            if im.getexif().get(0x0112, 1) in (2, 4, 5, 7):
                out["notes"].append("It's mirrored by its camera setting; DocPack will flip it to match how it looks.")
            if kind == "tiff" and frames > 1:
                pages = []
                for i in range(frames):
                    im.seek(i)
                    pages.append({"w": im.size[0], "h": im.size[1], "rotate": 0})
                out["pages"] = pages
                out["notes"].append(f"Multi-page TIFF: {frames} pages.")
            else:
                if frames > 1:
                    out["notes"].append("Animated image: only the first frame is used.")
                pages = [{"w": w, "h": h, "rotate": exif_rot}]
                out["pages"] = pages
            if kind not in ("jpeg", "png", "tiff"):
                out["flags"].append("reencoded")
    except Image.DecompressionBombError:
        out["error"] = "This image is too large to handle safely (over 180 megapixels)."
    except (OSError, SyntaxError, ValueError) as exc:
        out["error"] = f"This image can't be read ({exc.__class__.__name__})."
    return out


def inspect_file(path: str, password: str | None = None) -> dict[str, Any]:
    try:
        kind = sniff(path)
    except OSError as exc:
        return {"error": f"It can't be opened ({exc.strerror or exc})."}
    if kind is None:
        ext = os.path.splitext(path)[1].lower() or "this kind of file"
        return {"error": f"DocPack works with PDFs and images; {ext} isn't one of them."}
    if kind == "pdf":
        return inspect_pdf(path, password)
    return inspect_image(path, kind)
