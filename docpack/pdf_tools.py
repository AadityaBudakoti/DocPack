"""Read-only reports and visible PDF overlays. Called in a document worker."""
from __future__ import annotations

import difflib
import hashlib
import io
import json

import pikepdf
import pypdfium2 as pdfium
from PIL import ImageChops

from docpack.inspect import _walk_fields, _field_type


def features(pdf):
    root = pdf.Root
    form = root.get("/AcroForm") or {}
    fields = []
    _walk_fields(form.get("/Fields", []), fields)
    names = root.get("/Names") or {}
    return {
        "encrypted": bool(pdf.is_encrypted),
        "signed": bool((root.get("/Perms") or {}).get("/DocMDP") is not None or
                       any(_field_type(f) == "/Sig" and f.get("/V") is not None for f in fields)),
        "form_fields": len(fields),
        "xfa": "/XFA" in form,
        "portfolio": "/Collection" in root,
        "attachments": len(pdf.attachments),
        "opening_action": "/OpenAction" in root,
        "script_name_tree": "/JavaScript" in names,
        "javascript_actions": sum(1 for o in pdf.objects if isinstance(o, pikepdf.Dictionary)
                                   and (o.get("/S") == pikepdf.Name.JavaScript or "/JS" in o)),
        "bookmarks": "/Outlines" in root,
        "xmp_metadata": "/Metadata" in root,
    }


def check_pdf(data, edit=False):
    try:
        with pikepdf.open(io.BytesIO(data)) as pdf:
            if not 1 <= len(pdf.pages) <= 1000:
                raise ValueError("Select a PDF with 1 to 1,000 pages.")
            flags = features(pdf)
            if flags["encrypted"]:
                raise ValueError("Encrypted PDFs require the PDF workbench.")
            if edit and any(flags[k] for k in ("signed", "xfa", "portfolio")):
                raise ValueError("Signed PDFs, XFA forms and portfolios cannot be edited here.")
    except pikepdf.PasswordError:
        raise ValueError("This PDF is locked. Open it in the PDF workbench.") from None


def inspect_document(data):
    try:
        with pikepdf.open(io.BytesIO(data)) as pdf:
            if len(pdf.pages) > 1000:
                raise ValueError("Inspect up to 1,000 pages at a time.")
            result = dict(format="PDF " + pdf.pdf_version, bytes=len(data), pages=len(pdf.pages),
                          metadata_keys=sorted(pdf.docinfo.keys()), **features(pdf))
            pages = []
            fonts = set()
            for i, page in enumerate(pdf.pages, 1):
                for font in page.resources.get("/Font", {}).values():
                    fonts.add(str(font.get("/BaseFont", "Unknown"))[:120])
                pages.append(dict(page=i, rotation=int(page.obj.get("/Rotate", 0)) % 360,
                                  crop_box=[round(float(x), 2) for x in page.cropbox],
                                  annotations=len(page.obj.get("/Annots", []))))
            result.update(fonts=sorted(fonts), page_details=pages)
    except pikepdf.PasswordError:
        result = dict(encrypted=True, locked=True, bytes=len(data))
    return json.dumps(result, indent=2, ensure_ascii=False).encode()


def _render(doc, i):
    page = doc[i]
    try:
        w, h = page.get_size()
        bitmap = page.render(scale=min(1.5, 1200/max(w,h)), may_draw_forms=True)
        try:
            image = bitmap.to_pil().convert("RGB")
        finally:
            bitmap.close()
        text = page.get_textpage().get_text_bounded()
        return (round(w, 2), round(h, 2)), image, text
    finally:
        page.close()


def _fingerprints(doc):
    keys = []
    for i in range(len(doc)):
        size, image, text = _render(doc, i)
        keys.append((size, hashlib.sha256(image.tobytes()).digest(), hashlib.sha256(text.encode()).digest()))
    return keys


def compare(left, right):
    """Align unchanged pages before comparing replacements. Report 1-based indices."""
    check_pdf(left)
    check_pdf(right)
    changes = []
    with pdfium.PdfDocument(left) as a, pdfium.PdfDocument(right) as b:
        a.init_forms()
        b.init_forms()
        matcher = difflib.SequenceMatcher(None, _fingerprints(a), _fingerprints(b), autojunk=False)
        for op, i, end, j, stop in matcher.get_opcodes():
            if op == "equal":
                continue
            while i < end and j < stop:
                sa, ia, ta = _render(a, i)
                sb, ib, tb = _render(b, j)
                box = ImageChops.difference(ia, ib).getbbox() if ia.size == ib.size else None
                changes.append(dict(change="modified", before=i+1, after=j+1, size_changed=sa != sb,
                                    text_changed=ta != tb, appearance_changed=ia.size != ib.size or bool(box),
                                    changed_area_pixels=box, preview_size=ia.size))
                i += 1
                j += 1
            changes.extend(dict(change="removed", before=k+1) for k in range(i, end))
            changes.extend(dict(change="added", after=k+1) for k in range(j, stop))
        result = dict(pages_before=len(a), pages_after=len(b), differences=len(changes), changes=changes)
    return json.dumps(result, indent=2).encode()


def stamp(data, watermark="", numbers=False, start=1):
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.pdfbase.pdfmetrics import stringWidth

    check_pdf(data, edit=True)
    if not isinstance(watermark, str) or len(watermark) > 80 or any(not c.isprintable() for c in watermark):
        raise ValueError("Use up to 80 printable characters for the watermark.")
    watermark = watermark.strip()
    if not watermark and not numbers:
        raise ValueError("Enter a watermark or enable page numbers.")
    if not isinstance(start, int) or not 0 <= start <= 999999:
        raise ValueError("Choose a starting number from 0 to 999999.")
    try:
        watermark.encode("cp1252")
    except UnicodeEncodeError:
        raise ValueError("This watermark font supports Western European text only.") from None
    with pikepdf.open(io.BytesIO(data)) as pdf:
        buf = io.BytesIO()
        canvas = Canvas(buf, pageCompression=1)
        for i, page in enumerate(pdf.pages):
            x, y, r, t = map(float, page.cropbox)
            w, h = r-x, t-y
            if int(page.obj.get("/Rotate", 0)) % 180:
                w, h = h, w
            if not (36 <= min(w,h) and max(w,h) <= 14400):
                raise ValueError("A page has unsupported dimensions.")
            canvas.setPageSize((w,h))
            if watermark:
                canvas.saveState()
                canvas.translate(w/2,h/2)
                canvas.rotate(30)
                font = "Helvetica-Bold"
                size = min(min(w,h)*.13, .77*min(w,h)/stringWidth(watermark,font,1))
                canvas.setFont(font, size)
                canvas.setFillColorRGB(.28,.31,.36,alpha=.23)
                canvas.drawCentredString(0,-.32*size,watermark)
                canvas.restoreState()
            if numbers:
                font_size = min(11, w/6, h/10)
                canvas.setFont("Helvetica", font_size)
                canvas.drawCentredString(w/2,min(18,h/14),str(i+start))
            canvas.showPage()
        canvas.save()
        with pikepdf.open(io.BytesIO(buf.getvalue())) as layers:
            for page, layer in zip(pdf.pages, layers.pages, strict=True):
                page.add_overlay(layer, pikepdf.Rectangle(page.cropbox))
        out = io.BytesIO()
        pdf.save(out)
        with pikepdf.open(io.BytesIO(out.getvalue())) as check:
            if len(check.pages) != len(pdf.pages) or check.check_pdf_syntax():
                raise ValueError("The stamped PDF did not pass verification.")
    return out.getvalue()
