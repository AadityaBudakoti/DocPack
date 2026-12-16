"""Thumbnails and blank-page scores. Runs inside a worker process. Nothing is written to disk."""

from __future__ import annotations

import io
from typing import Any

from docpack.fsutil import long_path


def blank_score(img: Any) -> float:
    """1.0 = perfectly blank. Fraction of near-white pixels, pulled down by any dark ink."""
    g = img.convert("L").resize((64, int(64 * img.height / max(img.width, 1)) or 1))
    hist = g.histogram()
    total = sum(hist) or 1
    white = sum(hist[235:]) / total
    dark = sum(hist[:160]) / total
    return round(max(0.0, white - dark * 20), 4)


def thumbnail(path: str, kind: str, password: str | None, index: int, width: int) -> dict[str, Any]:
    if kind == "pdf":
        import pypdfium2 as pdfium

        doc = pdfium.PdfDocument(long_path(path), password=password or None)
        try:
            doc.init_forms()
            page = doc[index]
            w, _h = page.get_size()
            rot = page.get_rotation()
            if rot in (90, 270):
                w = page.get_size()[1]
            scale = min(width / max(w, 1), 6400/max(1,*page.get_size()))
            bitmap = page.render(scale=scale, may_draw_forms=True)
            try:
                img = bitmap.to_pil().convert("RGB")
            finally:
                bitmap.close()
        finally:
            doc.close()
    else:
        from docpack.images import normalized_image

        im, _alpha = normalized_image(path, index)  # camera rotation already applied
        im = im.convert("RGB")
        im.thumbnail((width, width * 4))
        img = im
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=False, compress_level=3)
    return {"png": buf.getvalue(), "blank": blank_score(img), "w": img.width, "h": img.height}


def outline_level1(path: str, password: str | None) -> list[tuple[str, int]]:
    """Top-level bookmarks as (title, 0-based page index), for splitting by chapter."""
    import pikepdf

    from docpack.assemble import resolve_dest

    out: list[tuple[str, int]] = []
    with pikepdf.open(long_path(path), password=password or "") as pdf:
        index = {p.objgen: i for i, p in enumerate(pdf.pages)}
        with pdf.open_outline() as ol:
            for it in ol.root:
                tgt = resolve_dest(pdf, it.destination) if it.destination is not None else None
                if tgt is None and it.action is not None and it.action.get("/S") == "/GoTo":
                    tgt = resolve_dest(pdf, it.action.get("/D"))
                if tgt is not None and tgt.objgen in index:
                    out.append((str(it.title), index[tgt.objgen]))
    return out
