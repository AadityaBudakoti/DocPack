"""Build a fresh image-only document. No input PDF objects cross the boundary."""
import hashlib
import io
import math
import re
import zlib

import pikepdf
import pypdfium2 as pdfium
from PIL import ImageDraw
from pikepdf import Dictionary, Name

from docpack.fsutil import long_path

PATTERNS = (
    r"\b\d{4}[ -]?\d{4}[ -]?\d{4}\b",
    r"\b[A-Z]{5}\d{4}[A-Z]\b",
    r"\b[6-9]\d{9}\b",
    r"[\w.+-]+@[\w.-]+\.\w+",
    r"\b\d{11,18}\b",
)


def validate(boxes, count):
    if not isinstance(boxes, dict):
        raise ValueError("Invalid redaction list.")
    for key, rects in boxes.items():
        if not key.isdecimal() or str(int(key)) != key or int(key) >= count or not rects:
            raise ValueError("Review the selected pages before exporting.")
        for x, y, right, bottom in rects:
            if not (0 <= x < right <= 1 and 0 <= y < bottom <= 1):
                raise ValueError("A redaction lies outside the page.")


def render(page, dpi):
    w, h = page.get_size()
    scale = min(dpi / 72, math.sqrt(16000000 / (w*h)), 10000 / max(w, h))
    bitmap = page.render(scale=scale, may_draw_forms=True)
    try:
        return bitmap.to_pil().convert("RGB")
    finally:
        bitmap.close()


def suggest(path, password, index, query):
    from docpack.ocr import DATA, words
    from tesserocr import PyTessBaseAPI

    with pdfium.PdfDocument(long_path(path), password=password or None) as doc:
        doc.init_forms()
        image = render(doc[index], 250)
    with PyTessBaseAPI(path=str(DATA), lang="eng+hin") as api:
        tokens = list(words(api, image))
    text = " ".join(t[-1] for t in tokens)
    pattern = re.escape(query.strip()) if query.strip() else "|".join(PATTERNS)
    hits = list(re.finditer(pattern, text, re.I))
    result = []
    pos = 0
    for x, y, w, h, value in tokens:
        if any(m.start() < pos + len(value) and m.end() > pos for m in hits):
            result.append([max(0, x-5)/image.width, max(0, y-5)/image.height,
                           min(1, (x+w+5)/image.width), min(1, (y+h+5)/image.height)])
        pos += len(value) + 1
    return result


def sanitized(page, boxes, dpi):
    image = render(page, dpi)
    draw = ImageDraw.Draw(image)
    w, h = image.size
    for x, y, right, bottom in boxes:
        draw.rectangle((int(x*w), int(y*h), math.ceil(right*w), math.ceil(bottom*h)), fill="black")
    return image


def build(source, dest, boxes, dpi=240, quality=0):
    checks = []
    with pdfium.PdfDocument(long_path(source)) as doc, pikepdf.new() as pdf:
        doc.init_forms()
        validate(boxes, len(doc))
        for i in range(len(doc)):
            page = doc[i]
            w, h = page.get_size()
            image = sanitized(page, boxes.get(str(i), []), dpi)
            page.close()
            if quality:
                buf = io.BytesIO()
                image.save(buf, "JPEG", quality=quality, optimize=True)
                data = buf.getvalue()
                stream = pdf.make_stream(data)
                stream.Filter = Name.DCTDecode
            else:
                data = image.tobytes()
                stream = pdf.make_stream(zlib.compress(data))
                stream.Filter = Name.FlateDecode
            stream.Type, stream.Subtype = Name.XObject, Name.Image
            stream.Width, stream.Height = image.size
            stream.ColorSpace, stream.BitsPerComponent = Name.DeviceRGB, 8
            target = pdf.add_blank_page(page_size=(w, h))
            target.Resources = Dictionary(XObject=Dictionary(Im0=stream))
            target.Contents = pdf.make_stream(f"q {w:.6f} 0 0 {h:.6f} 0 0 cm /Im0 Do Q".encode())
            checks.append(hashlib.sha256(data).hexdigest())
        pdf.save(long_path(dest))
    return checks


def verify(path, password, checks, jpeg):
    with pikepdf.open(long_path(path), password=password or "") as pdf:
        if len(pdf.pages) != len(checks) or any(k in pdf.Root for k in ("/AcroForm", "/Names", "/Outlines")):
            return ["Unexpected content in the rebuilt PDF."]
        for i, page in enumerate(pdf.pages):
            images = page.Resources.XObject
            if len(images) != 1 or "/Annots" in page.obj:
                return [f"Unexpected objects on page {i+1}."]
            data = images.Im0.read_raw_bytes() if jpeg else images.Im0.read_bytes()
            if hashlib.sha256(data).hexdigest() != checks[i]:
                return [f"The image on page {i+1} changed during export."]
    return []
