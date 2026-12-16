"""Local file conversion. Inputs and results stay in memory inside the worker."""
import io
import re
import zipfile

from docpack import formats, tables, office_render
from docpack.pdf_tools import check_pdf
from xml.sax.saxutils import escape

MAX_INPUT = 64 * 1024 * 1024
ROUTES = {
    "pdf": ("md", "txt", "pptx"),
    "pptx": ("md", "txt", "pdf"),
    "md": ("pdf", "pptx", "txt"),
    "txt": ("md", "pdf", "pptx"),
    **{k: tuple(v for v in ("png", "jpg", "webp", "pdf") if v != k)
       for k in ("jpg", "png", "webp", "bmp")},
}


formats.expand(ROUTES)


def _slides(data):
    from lxml import etree
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(i.file_size for i in z.infolist()) > 256 * 1024**2:
            raise ValueError("Presentation exceeds the unpacked size limit.")

        def xml(path):
            return etree.fromstring(z.read(path), etree.XMLParser(resolve_entities=False, no_network=True))

        links = {el.get("Id"): el.get("Target") for el in xml("ppt/_rels/presentation.xml.rels")}
        for slide in xml("ppt/presentation.xml").findall("p:sldIdLst/p:sldId", ns):
            target = links[slide.get("{" + ns["r"] + "}id")]
            path = target.lstrip("/") if target.startswith("/") else "ppt/" + target
            if not re.fullmatch(r"ppt/slides/slide\d+\.xml", path):
                raise ValueError("Unsupported slide reference.")
            lines = ["".join(p.itertext()).strip() for p in xml(path).findall(".//a:p", ns)]
            yield "\n".join(line for line in lines if line)


def _pdf(text):
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    import reportlab
    from pathlib import Path
    font = TTFont("DocPackText", str(Path(reportlab.__file__).parent / "fonts" / "Vera.ttf"))
    pdfmetrics.registerFont(font)
    styles = getSampleStyleSheet()
    body = []
    for line in text.splitlines():
        if line.strip() == "---":
            body.append(PageBreak())
            continue
        if not line.strip():
            body.append(Spacer(1, 6))
            continue
        heading = re.match(r"^(#{1,3})\s+", line)
        style = styles["Heading" + str(len(heading[1])) if heading else "BodyText"]
        style.fontName = "DocPackText"
        line = line[heading.end():] if heading else line
        if any(ord(c) not in font.face.charWidths and not c.isspace() for c in line):
            raise ValueError("The PDF font lacks some characters. Try Markdown or PowerPoint.")
        body.append(Paragraph(escape(line), style))
    out = io.BytesIO()
    SimpleDocTemplate(out).build(body)
    return out.getvalue()


def _deck(text=None, doc=None, template="classic"):
    from pptx import Presentation
    from pptx.util import Pt
    deck = Presentation()
    if doc is not None:
        if len(doc) > 150:
            raise ValueError("Split the PDF into groups of 150 pages or fewer.")
        for page in doc:
            w, h = page.get_size()
            scale = min(1600/max(w,h), 3)
            image = io.BytesIO()
            page.render(scale=scale).to_pil().save(image, "PNG")
            slide = deck.slides.add_slide(deck.slide_layouts[6])
            size = min(deck.slide_width/w, deck.slide_height/h)
            width, height = int(size*w), int(size*h)
            slide.shapes.add_picture(image, (deck.slide_width-width)//2,
                                     (deck.slide_height-height)//2, width, height)
            page.close()
    else:
        if text.count("\n---") > 300:
            raise ValueError("Split this presentation into smaller files.")
        for section in re.split(r"(?m)^---[ \t]*\r?$", text):
            if not section.strip():
                continue
            lines = section.strip().splitlines()
            slide = deck.slides.add_slide(deck.slide_layouts[1])
            slide.shapes.title.text = lines[0].lstrip("# ")
            frame = slide.placeholders[1].text_frame
            frame.text = "\n".join(lines[1:])
            for para in frame.paragraphs:
                para.font.size = Pt(20)
    if template != "classic" and doc is None:
        from pptx.dml.color import RGBColor
        navy = template == "navy"
        for slide in deck.slides:
            bg = slide.background.fill
            bg.solid()
            bg.fore_color.rgb = RGBColor.from_string("12283D" if navy else "F7F4EB")
            for shape in slide.shapes:
                if not shape.has_text_frame:
                    continue
                for p in shape.text_frame.paragraphs:
                    p.font.name = "Calibri"
                    p.font.color.rgb = RGBColor.from_string("F0F7FF" if navy else "243F34")
                    if shape == slide.shapes.title:
                        p.font.bold = True
                        p.font.size = Pt(32)
    out = io.BytesIO()
    deck.save(out)
    return out.getvalue()


def convert(data, source, target, template="classic", layout=None):
    if not data or len(data) > MAX_INPUT or target not in ROUTES.get(source, ()):
        raise ValueError("Choose a supported conversion and a file up to 64 MB.")
    formats.check_archive(data, source)
    if target == "pdf" and source in office_render.FORMATS:
        if layout or (layout is None and office_render.runtime()):
            return office_render.render(data, source)
    if source in formats.TABLES:
        return tables.table(data, source, target)
    if source == "pdf":
        check_pdf(data)
        if target == "xlsx":
            return tables.extract_tables(data)
        if target == "zip":
            return formats.page_images(data)
        if target in ("md", "docx"):
            md = formats.pdf_markdown(data)
            return md if target == "md" else formats.document(md, "md", "docx")
    if source in formats.DOCUMENTS or source == "txt":
        if target in formats.DOCUMENTS and not (source == "txt" and target == "md"):
            return formats.document(data, source, target)
        if source not in ("md","txt"):
            text = formats.document(data, source, "txt")
            if target == "txt":
                return text
            return _pdf(text.decode()) if target == "pdf" else _deck(text.decode(), template=template)
    if source == "pdf":
        import pypdfium2 as pdfium
        with pdfium.PdfDocument(data) as doc:
            if target == "pptx":
                return _deck(doc=doc)
            parts = []
            for page in doc:
                parts.append(page.get_textpage().get_text_bounded().strip())
                page.close()
            if not any(parts):
                raise ValueError("No selectable text found. Make this scan searchable first.")
    elif source == "pptx":
        parts = list(_slides(data))
        if not any(parts):
            raise ValueError("The slides contain no readable text.")
        if target == "docx":
            return formats.document("\n\n---\n\n".join(parts).encode(), "md", "docx")
    elif source in ("txt", "md"):
        parts = [data.decode("utf-8-sig")]
    else:
        from PIL import Image, ImageOps
        with Image.open(io.BytesIO(data)) as im:
            if im.width * im.height > 40000000 or getattr(im, "n_frames", 1) > 1:
                raise ValueError("Choose a single image up to 40 megapixels.")
            image = ImageOps.exif_transpose(im).convert("RGBA")
            if target in ("jpg", "pdf"):
                bg = Image.new("RGB", image.size, "white")
                bg.paste(image, mask=image.getchannel("A"))
                image = bg
            image.info.clear()
            out = io.BytesIO()
            image.save(out, "JPEG" if target == "jpg" else target.upper(), quality=92)
            return out.getvalue()
    if target == "md" and source in ("pdf", "pptx"):
        label = "Page" if source == "pdf" else "Slide"
        return "\n\n---\n\n".join(f"## {label} {i}\n\n{p}" for i,p in enumerate(parts,1)).encode()
    text = "\n\n---\n\n".join(parts)
    if not text.strip():
        raise ValueError("No text found.")
    if target == "pdf":
        return _pdf(text)
    if target == "pptx":
        return _deck(text, template=template)
    return text.encode()
