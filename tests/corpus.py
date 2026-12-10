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
