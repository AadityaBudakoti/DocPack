"""Offline English and Hindi recognition. Run inside the export worker."""
from pathlib import Path
from math import sqrt

import pypdfium2 as pdfium
from pikepdf import Dictionary, Name

DATA = Path(__file__).with_name("tessdata")


def _font(pdf):
    # Tesseract's glyphless TrueType font. Each CID represents a BMP code point.
    data = (DATA / "pdf.ttf").read_bytes()
    face = pdf.make_stream(data)
    face.Length1 = len(data)
    name = Name.GlyphLessFont
    descriptor = pdf.make_indirect(Dictionary(
        Type=Name.FontDescriptor, FontName=name, Flags=4, FontBBox=[0, -200, 1000, 800],
        ItalicAngle=0, Ascent=800, Descent=-200, CapHeight=800, StemV=80, FontFile2=face,
    ))
    descendant = pdf.make_indirect(Dictionary(
        Type=Name.Font, Subtype=Name.CIDFontType2, BaseFont=name, DW=1000,
        CIDSystemInfo=Dictionary(Registry="Adobe", Ordering="Identity", Supplement=0),
        CIDToGIDMap=pdf.make_stream(b"\x00\x01" * 65536), FontDescriptor=descriptor,
    ))
    mapping = pdf.make_stream(b"""/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def /CMapType 2 def
1 begincodespacerange <0000> <FFFF> endcodespacerange
1 beginbfrange <0000> <FFFF> <0000> endbfrange
endcmap CMapName currentdict /CMap defineresource pop end end""")
    return pdf.make_indirect(Dictionary(
        Type=Name.Font, Subtype=Name.Type0, BaseFont=name, Encoding=Name("/Identity-H"),
        DescendantFonts=[descendant], ToUnicode=mapping,
    ))


def words(api, image):
    api.SetImage(image)
    for row in api.GetTSVText(0).splitlines():
        fields = row.split("\t", 11)
        if len(fields) == 12 and fields[0] == "5" and fields[-1].strip():
            yield (*map(int, fields[6:10]), fields[-1].strip())


def _layer(page, font, positions, boxes):
    commands = []
    for x, y, w, h, text in boxes:
        if not w or not h:
            continue
        # Map all three corners so crop offsets and /Rotate are included.
        a, b = positions.to_page(x, y + h)
        c, d = positions.to_page(x + w, y + h)
        e, f = positions.to_page(x, y)
        data = text.encode("utf-16-be")
        n = len(data) // 2
        matrix = ((c-a)/n, (d-b)/n, e-a, f-b, a + .2*(e-a), b + .2*(f-b))
        commands.append(" ".join(f"{v:.6f}" for v in matrix) + f" Tm <{data.hex()}> Tj")
    if not commands:
        return False
    key = page.add_resource(font, Name.Font)
    stream = f"q BT {key} 1 Tf 3 Tr\n" + "\n".join(commands) + "\nET Q\n"
    page.contents_add(stream.encode("ascii"), prepend=True)
    return True


def add_text(pdf, source):
    from tesserocr import PyTessBaseAPI

    counts = dict(recognized=0, skipped=0, empty=0)
    counts["text_pages"] = []
    font = _font(pdf)
    with PyTessBaseAPI(path=str(DATA), lang="eng+hin") as api, pdfium.PdfDocument(source) as doc:
        if not {"eng", "hin"}.issubset(api.GetLoadedLanguages()):
            raise ValueError("English and Hindi language files are required.")
        for i, target in enumerate(pdf.pages):
            page = doc[i]
            try:
                if page.get_textpage().get_text_bounded().strip():
                    counts["skipped"] += 1
                    continue
                w, h = page.get_size()
                scale = min(300 / 72, sqrt(16000000 / (w*h)), 10000 / max(w, h))
                bitmap = page.render(scale=scale, grayscale=True)
                try:
                    added = _layer(target, font, bitmap.get_posconv(page), words(api, bitmap.to_pil()))
                    if added:
                        counts["text_pages"].append(i)
                    counts["recognized" if added else "empty"] += 1
                finally:
                    bitmap.close()
            finally:
                page.close()
    return counts
