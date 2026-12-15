"""The integrity check: proof that every page came out as it went in. Runs in worker processes.

1. qpdf reopens the output with no syntax problems, and the page count matches the plan.
2. Each output page is rendered by PDFium and compared pixel for pixel with its source page,
   rendered at the same rotation. Pages whose form fields or signature were flattened may only
   differ inside those annotations' rectangles.
3. Image pages: the embedded image matches the original (JPEG bytes, or decoded pixels).
4. The number of form-field widgets matches what the builder said it wrote.
5. Phase 2: a locked file must not open without its password and must be AES-256; hidden info,
   attachments and scripts the user asked to remove must really be gone.
"""

from __future__ import annotations

import math
from typing import Any

from docpack.config import MAX_RENDER_PIXELS
from docpack.fsutil import long_path
from docpack.images import embedded_image_digest, image_ref

CHECK_DPI = 72


def _lock_problems(out_path: str, password: str | None) -> list[str]:
    import pikepdf

    try:
        with pikepdf.open(long_path(out_path)):
            return ["The new file opens without a password; it should be locked."]
    except pikepdf.PasswordError:
        pass
    try:
        with pikepdf.open(long_path(out_path), password=password or "") as pdf:
            enc = pdf.encryption
            if enc.R != 6 or enc.stream_method != pikepdf.models.EncryptionMethod.aesv3:  # AES-256 (R6)
                return ["The new file isn't locked with AES-256 as it should be."]
    except pikepdf.PasswordError:
        return ["The new file doesn't open with the password you chose."]
    return []


def structure_check(out_path: str, plan: dict[str, Any], password: str | None = None) -> list[str]:
    import pikepdf

    fin = plan.get("finish") or {}
    problems: list[str] = []
    if fin.get("encrypted"):
        problems += _lock_problems(out_path, password)
        if problems:
            return problems
    try:
        pdf = pikepdf.open(long_path(out_path), password=password or "")
    except pikepdf.PdfError as exc:
        return [f"The new file can't be opened ({str(exc).splitlines()[0][:120]})."]
    with pdf:
        syntax = pdf.check_pdf_syntax()
        if syntax:
            problems.append(f"The new file has structural problems: {syntax[0][:160]}")
        if len(pdf.pages) != len(plan["pages"]):
            problems.append(f"The new file has {len(pdf.pages)} pages; it should have {len(plan['pages'])}.")
        from docpack.assemble import count_widgets

        w = count_widgets(pdf)
        if w != plan.get("expected_widgets", 0):
            problems.append(f"The new file has {w} form fields; it should have {plan.get('expected_widgets', 0)}.")
        scrub_opts = fin.get("scrub")
        if scrub_opts:
            from docpack.scrub import leftovers

            problems += leftovers(pdf, **scrub_opts)
    if plan.get("rebuilt"):
        from docpack.visual import verify
        problems += verify(out_path, password, plan["rebuilt"], plan.get("jpeg", False))
    return problems


def _scale_for(page: Any) -> float:
    w, h = page.get_size()
    s = CHECK_DPI / 72.0
    if w * h * s * s > MAX_RENDER_PIXELS:
        s = math.sqrt(MAX_RENDER_PIXELS / (w * h))
    return s


def _render(page: Any, scale: float, rotation: int):
    return page.render(scale=scale, rotation=rotation, may_draw_forms=True).to_pil().convert("RGB")


def _annotation_boxes(page: Any, bitmap: Any, rotation: int) -> list[tuple[int, int, int, int]]:
    """Device-pixel boxes of a source page's annotations (where flattening may change pixels)."""
    import pypdfium2.raw as raw

    boxes = []
    n = raw.FPDFPage_GetAnnotCount(page.raw)
    posconv = bitmap.get_posconv(page)
    for i in range(n):
        annot = raw.FPDFPage_GetAnnot(page.raw, i)
        if not annot:
            continue
        rect = raw.FS_RECTF()
        if raw.FPDFAnnot_GetRect(annot, rect):
            pts = [posconv.to_bitmap(x, y) for x, y in ((rect.left, rect.bottom), (rect.right, rect.top), (rect.left, rect.top), (rect.right, rect.bottom))]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            boxes.append((min(xs) - 3, min(ys) - 3, max(xs) + 3, max(ys) + 3))
        raw.FPDFPage_CloseAnnot(annot)
    return boxes


def _diff_outside(a: Any, b: Any, boxes: list[tuple[int, int, int, int]]) -> bool:
    """True if a and b differ anywhere outside `boxes`."""
    from PIL import Image, ImageChops, ImageDraw

    diff = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v else 0)
    if not diff.getbbox():
        return False
    mask = Image.new("L", diff.size, 255)
    draw = ImageDraw.Draw(mask)
    for box in boxes:
        draw.rectangle(box, fill=0)
    return ImageChops.multiply(diff, mask).getbbox() is not None


def check_pages(
    out_path: str, plan: dict[str, Any], sources: dict[str, Any], start: int, end: int, password: str | None = None
) -> list[str]:
    """Compare output pages [start, end) with their sources."""
    import pypdfium2 as pdfium

    problems: list[str] = []
    out_doc = pdfium.PdfDocument(long_path(out_path), password=password or None)
    out_doc.init_forms()
    docs: dict[str, Any] = {}
    out_pdf = None
    try:
        for k in range(start, end):
            if k in plan.get("finish", {}).get("stats", {}).get("text_pages", []):
                if not out_doc[k].get_textpage().get_text_bounded().strip():
                    problems.append(f"Page {k + 1}: the searchable text layer is missing.")
            if plan.get("rebuilt"):
                if not out_doc[k].render(scale=_scale_for(out_doc[k])):
                    problems.append(f"Could not render page {k+1}.")
                continue
            meta = plan["pages"][k]
            src = sources[meta["src"]]
            if meta["kind"] == "image":
                import pikepdf

                if out_pdf is None:
                    out_pdf = pikepdf.open(long_path(out_path), password=password or "")
                got = embedded_image_digest(out_pdf.pages[k].obj)
                want = image_ref(src["path"], meta["index"])
                if got is None or got.kind != want.kind or got.digest != want.digest or got.alpha_digest != want.alpha_digest:
                    problems.append(f"Page {k + 1}: the image doesn't match {src['name']}.")
                continue
            doc = docs.get(meta["src"])
            if doc is None:
                doc = pdfium.PdfDocument(long_path(src["path"]), password=src.get("password") or None)
                doc.init_forms()
                docs[meta["src"]] = doc
            sp = doc[meta["index"]]
            op = out_doc[k]
            scale = _scale_for(sp)
            sbm = sp.render(scale=scale, rotation=meta["rotate"], may_draw_forms=True)
            a = sbm.to_pil().convert("RGB")
            b = _render(op, scale, 0)
            if a.size != b.size:
                problems.append(f"Page {k + 1} came out a different size from page {meta['index'] + 1} of {src['name']}.")
                continue
            if a.tobytes() == b.tobytes():
                continue
            if meta.get("flattened") and not _diff_outside(a, b, _annotation_boxes(sp, sbm, meta["rotate"])):
                continue  # only the flattened fields/signature look slightly different
            problems.append(f"Page {k + 1} doesn't match page {meta['index'] + 1} of {src['name']}.")
            if len(problems) >= 10:
                break
    finally:
        for d in docs.values():
            d.close()
        out_doc.close()
        if out_pdf is not None:
            out_pdf.close()
    return problems
