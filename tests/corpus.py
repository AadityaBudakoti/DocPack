"""Generates the test PDFs and images: plain, rotated, mixed sizes, bookmarks, internal links,
forms, a (fake) signed document, encrypted, owner-restricted, damaged, XFA, and images."""

from __future__ import annotations

import zlib
from pathlib import Path

import pikepdf
from pikepdf import Array, Dictionary, Name, OutlineItem, String
from PIL import Image

LETTER = (612, 792)
A4 = (595, 842)


def _font(pdf):
    return pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))


def _page(pdf, font, text: str, size=LETTER, shade=0.2):
    pg = pdf.add_blank_page(page_size=size)
    pg.Resources = Dictionary(Font=Dictionary(F1=font))
    body = f"BT /F1 30 Tf 60 {size[1] - 100} Td ({text}) Tj ET {shade} 0.4 0.8 rg 60 120 {size[0] - 160} 140 re f"
    pg.Contents = pdf.make_stream(body.encode())
    return pg


def plain(path: Path, n: int, label: str, size=LETTER, rotate: int = 0, bookmarks: bool = False, links: bool = False) -> Path:
    pdf = pikepdf.new()
    font = _font(pdf)
    for i in range(n):
        pg = _page(pdf, font, f"{label} page {i + 1}", size, shade=round(0.1 + 0.08 * i, 2))
        if rotate:
            pg.Rotate = rotate
    if links and n >= 3:
        # page 1 links to page 3 (explicit) and to "chapter2" (named, page 2); page 3 links to the web
        pdf.Root.Names = Dictionary(Dests=Dictionary(Names=Array([String("chapter2"), Array([pdf.pages[1].obj, Name.Fit])])))
        a1 = Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[60, 60, 200, 90], Border=[0, 0, 0], Dest=Array([pdf.pages[2].obj, Name.Fit]))
        a2 = Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[220, 60, 360, 90], Border=[0, 0, 0], A=Dictionary(S=Name.GoTo, D=String("chapter2")))
        pdf.pages[0].Annots = pdf.make_indirect(Array([pdf.make_indirect(a1), pdf.make_indirect(a2)]))
        a3 = Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[60, 60, 200, 90], Border=[0, 0, 0], A=Dictionary(S=Name.URI, URI=String("https://example.com")))
        pdf.pages[2].Annots = pdf.make_indirect(Array([pdf.make_indirect(a3)]))
    if bookmarks:
        with pdf.open_outline() as ol:
            for i in range(n):
                item = OutlineItem(f"Chapter {i + 1}", i)
                item.children.append(OutlineItem(f"Section {i + 1}.1", i))
                ol.root.append(item)
    pdf.save(path)
    return path


def form(path: Path, fields: list[tuple[str, str]], signed: bool = False, xfa: bool = False, pages: int = 2) -> Path:
    pdf = pikepdf.new()
    font = _font(pdf)
    for i in range(pages):
        _page(pdf, font, f"Form page {i + 1}")
    widgets = []
    for j, (name, value) in enumerate(fields):
        page = pdf.pages[j % pages]
        ap = pdf.make_stream(
            f"/Tx BMC BT /F1 14 Tf 2 6 Td ({value}) Tj ET EMC".encode(),
            Type=Name.XObject, Subtype=Name.Form, BBox=[0, 0, 200, 24], Resources=Dictionary(Font=Dictionary(F1=font)),
        )
        w = pdf.make_indirect(Dictionary(
            Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String(name), V=String(value),
            Rect=[60, 600 - 40 * (j // pages), 260, 624 - 40 * (j // pages)], F=4, P=page.obj, AP=Dictionary(N=ap), DA=String("/F1 14 Tf 0 g"),
        ))
        annots = page.obj.get("/Annots")
        if annots is None:
            page.Annots = pdf.make_indirect(Array([w]))
        else:
            annots.append(w)
        widgets.append(w)
    if signed:
        ap = pdf.make_stream(b"0 0 1 rg 0 0 200 40 re f", Type=Name.XObject, Subtype=Name.Form, BBox=[0, 0, 200, 40])
        sig_v = pdf.make_indirect(Dictionary(Type=Name.Sig, Filter=Name("/Adobe.PPKLite"), ByteRange=Array([0, 10, 20, 30]), Contents=String(b"\x00" * 16)))
        sw = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Sig, T=String("Signature1"), V=sig_v,
                                          Rect=[300, 100, 500, 140], F=4, P=pdf.pages[-1].obj, AP=Dictionary(N=ap)))
        annots = pdf.pages[-1].obj.get("/Annots")
        if annots is None:
            pdf.pages[-1].Annots = pdf.make_indirect(Array([sw]))
        else:
            annots.append(sw)
        widgets.append(sw)
    acro = Dictionary(Fields=Array(widgets), DA=String("/F1 14 Tf 0 g"), DR=Dictionary(Font=Dictionary(F1=font)))
    if signed:
        acro.SigFlags = 3
    if xfa:
        acro.XFA = pdf.make_stream(b"<xdp:xdp/>")
    pdf.Root.AcroForm = pdf.make_indirect(acro)
    pdf.save(path)
    return path


def encrypted(path: Path, src: Path, user: str = "pw", owner: str = "own", allow_assembly: bool = True) -> Path:
    with pikepdf.open(src) as pdf:
        pdf.save(path, encryption=pikepdf.Encryption(user=user, owner=owner, R=6, allow=pikepdf.Permissions(modify_assembly=allow_assembly)))
    return path


def damaged(path: Path, src: Path) -> Path:
    raw = src.read_bytes()
    cut = raw.rfind(b"xref")
    path.write_bytes(raw[:cut] + b"garbage\n")
    return path


def jpeg(path: Path, size=(900, 600), color=(200, 60, 40), orientation: int = 1, dpi: int | None = None) -> Path:
    im = Image.new("RGB", size, color)
    for x in range(0, size[0], 50):
        for y in range(0, size[1], 50):
            if (x // 50 + y // 50) % 2:
                im.putpixel((x, y), (0, 0, 0))
    exif = Image.Exif()
    exif[0x0112] = orientation
    kw = {"quality": 88, "exif": exif.tobytes()}
    if dpi:
        kw["dpi"] = (dpi, dpi)
    im.save(path, "JPEG", **kw)
    return path


def png_alpha(path: Path) -> Path:
    im = Image.new("RGBA", (300, 200), (10, 120, 200, 255))
    for x in range(150):
        for y in range(200):
            im.putpixel((x, y), (10, 120, 200, (x * 255) // 150))
    im.save(path)
    return path


def tiff_pages(path: Path, n: int = 3) -> Path:
    frames = [Image.new("L", (400, 500), 40 + 60 * i) for i in range(n)]
    frames[0].save(path, save_all=True, append_images=frames[1:], compression="tiff_deflate")
    return path


def one_bit(path: Path) -> Path:
    im = Image.new("1", (640, 480), 1)
    for x in range(100, 540):
        im.putpixel((x, 240), 0)
    im.save(path)
    return path


def blank(path: Path) -> Path:
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=LETTER)
    pdf.save(path)
    return path


__all__ = ["plain", "form", "encrypted", "damaged", "jpeg", "png_alpha", "tiff_pages", "one_bit", "blank", "zlib", "A4", "LETTER"]


# ---- Phase 2 corpus -----------------------------------------------------------------------
def _noise_gray(w: int, h: int, seed: int, levels: tuple[int, ...] | None = None) -> Image.Image:
    """Text-like gray pixels: a white page with dark 'lines'. Deterministic."""
    import random

    rnd = random.Random(seed)
    im = Image.new("L", (w, h), 255)
    px = im.load()
    for y in range(20, h - 20, 14):
        for x in range(20, w - 20):
            if rnd.random() < 0.35:
                for dy in range(5):
                    px[x, y + dy] = rnd.choice(levels) if levels else rnd.randint(0, 120)
    return im


def _image_xobject(pdf, im: Image.Image, icc: bool = False, smask: Image.Image | None = None):
    mode = im.mode
    cs = {"L": Name.DeviceGray, "RGB": Name.DeviceRGB}[mode]
    if icc:
        prof = pdf.make_stream(_srgb_icc(), N=3)
        cs = Array([Name.ICCBased, prof])
    x = pdf.make_stream(zlib.compress(im.tobytes(), 1), Type=Name.XObject, Subtype=Name.Image, Width=im.width, Height=im.height,
                        ColorSpace=cs, BitsPerComponent=8, Filter=Name.FlateDecode)
    if smask is not None:
        x.SMask = pdf.make_stream(zlib.compress(smask.tobytes(), 1), Type=Name.XObject, Subtype=Name.Image, Width=smask.width,
                                  Height=smask.height, ColorSpace=Name.DeviceGray, BitsPerComponent=8, Filter=Name.FlateDecode)
    return x


def _srgb_icc() -> bytes:
    from PIL import ImageCms

    return ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()


def _image_pages(path: Path, images: list, **kw) -> Path:
    pdf = pikepdf.new()
    for im in images:
        pg = pdf.add_blank_page(page_size=(im.width * 0.5, im.height * 0.5))
        x = _image_xobject(pdf, im, **kw)
        pg.Resources = Dictionary(XObject=Dictionary(Im0=x))
        pg.Contents = pdf.make_stream(f"q {im.width * 0.5} 0 0 {im.height * 0.5} 0 0 cm /Im0 Do Q".encode())
    pdf.save(path)
    return path


def gray_rgb_scan(path: Path, pages: int = 2, icc: bool = False) -> Path:
    """A 'phone scan' of a paper page stored as RGB although every pixel is gray."""
    return _image_pages(path, [_noise_gray(400, 520, i).convert("RGB") for i in range(pages)], icc=icc)


def bilevel_rgb_scan(path: Path) -> Path:
    return _image_pages(path, [_noise_gray(400, 520, 7, levels=(0,)).convert("RGB")])


def gray_rgb_with_smask(path: Path) -> Path:
    im = _noise_gray(300, 300, 3).convert("RGB")
    mask = Image.linear_gradient("L").resize((300, 300))
    return _image_pages(path, [im], smask=mask)


def jpeg_only(path: Path, tmp_jpeg: Path) -> Path:
    pdf = pikepdf.new()
    for k in range(2):  # two different photos: nothing to dedupe, nothing lossless to gain
        jpeg(tmp_jpeg, size=(800, 600), color=(200, 60 + 80 * k, 40))
        data = tmp_jpeg.read_bytes()
        pg = pdf.add_blank_page(page_size=(400, 300))
        x = pdf.make_stream(data, Type=Name.XObject, Subtype=Name.Image, Width=800, Height=600, ColorSpace=Name.DeviceRGB,
                            BitsPerComponent=8)
        x.Filter = Name.DCTDecode
        pg.Resources = Dictionary(XObject=Dictionary(Im0=x))
        pg.Contents = pdf.make_stream(b"q 400 0 0 300 0 0 cm /Im0 Do Q")
    pdf.save(path)
    return path


def repeated_logo(folder: Path, copies: int = 3) -> list[Path]:
    """Separate one-page PDFs that each embed the same logo image (as letterheads do)."""
    logo = _noise_gray(200, 80, 42).convert("RGB")
    out = []
    for i in range(copies):
        pdf = pikepdf.new()
        font = _font(pdf)
        pg = _page(pdf, font, f"Letter {i + 1}")
        pg.Resources.XObject = Dictionary(Logo=_image_xobject(pdf, logo))
        pg.Contents = pdf.make_stream(pg.Contents.read_bytes() + b" q 200 0 0 80 300 650 cm /Logo Do Q")
        p = folder / f"letter{i + 1}.pdf"
        pdf.save(p)
        out.append(p)
    return out


def metadata_heavy(path: Path, open_action: str = "js") -> Path:
    """Everything 'hidden info' covers, plus a form field named "name" that must survive."""
    tmp = path.with_suffix(".base.pdf")
    form(tmp, [("name", "Aaditya")], pages=2)
    pdf = pikepdf.open(tmp)
    with pdf.open_metadata(set_pikepdf_as_editor=False, update_docinfo=False) as meta:
        meta["dc:creator"] = ["Aaditya"]
    info = Dictionary(Title=String("Statement"), Author=String("Aaditya"), Creator=String("Word"), Producer=String("Acrobat"),
                      CreationDate=String("D:20260101"), ModDate=String("D:20260102"), Company=String("Graphic Era"))
    pdf.trailer.Info = pdf.make_indirect(info)
    pg = pdf.pages[0]
    pg.obj.Metadata = pdf.make_stream(b"<x:xmpmeta/>", Type=Name.Metadata, Subtype=Name.XML)
    pg.obj.PieceInfo = Dictionary(Illustrator=Dictionary(Private=String("secret")))
    pg.obj.Thumb = pdf.make_stream(b"\x00" * 12, Width=2, Height=2, ColorSpace=Name.DeviceRGB, BitsPerComponent=8)
    pg.obj.AA = Dictionary(O=Dictionary(S=Name.JavaScript, JS=String("app.alert('open')")))
    note = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Text, Rect=[10, 10, 30, 30], Contents=String("check this"),
                                        T=String("Aaditya"), M=String("D:20260103")))
    annots = pg.obj.get("/Annots")
    if annots is None:
        pg.obj.Annots = Array([note])
    else:
        annots.append(note)
    pdf.attachments["notes.txt"] = pikepdf.AttachedFileSpec(pdf, b"private notes", filename="notes.txt")
    pdf.Root.Names.JavaScript = Dictionary(Names=Array([String("init"), Dictionary(S=Name.JavaScript, JS=String("var a=1;"))]))
    if open_action == "js":
        pdf.Root.OpenAction = Dictionary(S=Name.JavaScript, JS=String("app.alert('hi')"))
    else:
        pdf.Root.OpenAction = Array([pdf.pages[1].obj, Name.Fit])
    pdf.save(path)
    pdf.close()
    tmp.unlink()
    return path


def pdfa(path: Path) -> Path:
    plain(path, 1, "Archive")
    with pikepdf.open(path, allow_overwriting_input=True) as pdf:
        with pdf.open_metadata(set_pikepdf_as_editor=False) as meta:
            meta["pdfaid:part"] = "2"
            meta["pdfaid:conformance"] = "B"
        pdf.save(path)
    return path
