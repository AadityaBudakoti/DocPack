"""Add visual markup without rasterizing the source pages."""
import io

import pikepdf
from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from docpack.pdf_tools import check_pdf
from docpack.formats import MAX_RESULT
from docpack.convert import MAX_INPUT


def edit_pdf(body, plan):
    size = plan["bytes"]
    if not 0 < size <= min(len(body), MAX_INPUT):
        raise ValueError("Choose a PDF up to 64 MB.")
    data = body[:size]
    check_pdf(data, edit=True)
    header, footer = (plan.get(key, "").strip() for key in ("header", "footer"))
    for value in (header, footer):
        if len(value) > 100 or not value.isprintable() and value:
            raise ValueError("Use a single line of up to 100 characters.")
        try:
            value.encode("cp1252")
        except UnicodeError:
            raise ValueError("Use Western European characters for running headers and footers.") from None
    with pikepdf.open(io.BytesIO(data)) as pdf:
        count = len(pdf.pages)
        layers = {}
        for index, length in plan.get("layers", []):
            if index in layers or not 0 <= index < count or not 0 < length <= len(body)-size:
                raise ValueError("Invalid page layer.")
            layers[index] = memoryview(body)[size:size+length]
            size += length
        if size != len(body):
            raise ValueError("Unexpected layer data.")
        for index, page in enumerate(pdf.pages):
            if index not in layers and not (header or footer):
                continue
            x, y, right, top = map(float, page.cropbox)
            w, h = right-x, top-y
            if int(page.obj.get("/Rotate", 0)) % 180:
                w, h = h, w
            if not 36 <= min(w, h) <= max(w, h) <= 14400:
                raise ValueError("Unsupported page size.")
            buf = io.BytesIO()
            canvas = Canvas(buf, pagesize=(w, h), pageCompression=1)
            if index in layers:
                with Image.open(io.BytesIO(layers[index]), formats=["PNG"]) as img:
                    if img.mode != "RGBA" or img.width*img.height > 16000000:
                        raise ValueError("Invalid markup image.")
                    canvas.drawImage(ImageReader(img), 0, 0, w, h, mask="auto")
            for value, baseline in ((header, h-18), (footer, 10)):
                if value:
                    value = value.replace("{page}", str(index+1)).replace("{pages}", str(count))
                    size_pt = min(10, (w-24)/max(1, canvas.stringWidth(value, "Helvetica", 1)))
                    if size_pt < 5:
                        raise ValueError("Shorten the header or footer for this page size.")
                    canvas.setFont("Helvetica", size_pt)
                    canvas.drawCentredString(w/2, baseline, value)
            canvas.showPage()
            canvas.save()
            with pikepdf.open(buf) as overlay:
                page.add_overlay(overlay.pages[0], pikepdf.Rectangle(page.cropbox))
        if plan.get("bookmarks"):
            with pdf.open_outline() as outline:
                for index, title in plan["bookmarks"]:
                    if not 0 <= index < count or not 1 <= len(title.strip()) <= 100:
                        raise ValueError("Check the bookmark title and page.")
                    outline.root.append(pikepdf.OutlineItem(title.strip(), index))
        out = io.BytesIO()
        pdf.save(out)
    if out.tell() > MAX_RESULT:
        raise ValueError("The edited file is too large. Use fewer images.")
    with pikepdf.open(out) as result:
        if len(result.pages) != count or result.check_pdf_syntax():
            raise ValueError("The edited PDF did not pass verification.")
    return out.getvalue()
