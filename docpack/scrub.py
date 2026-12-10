"""Removing hidden information (Phase 2).

`scrub` removes it; `leftovers` is the independent check the guard runs on the saved file.
"""

from __future__ import annotations

from typing import Any, Iterator

import pikepdf
from pikepdf import Dictionary, Name

HIDDEN_KEYS = ("/Metadata", "/PieceInfo", "/Thumb")
SCRIPT_KEYS = ("/OpenAction", "/AA", "/JS", "/JavaScript")


def _dicts(pdf: pikepdf.Pdf) -> Iterator[Any]:
    for obj in pdf.objects:
        if isinstance(obj, (Dictionary, pikepdf.Stream)):
            yield obj


def _annots(pdf: pikepdf.Pdf) -> Iterator[Any]:
    for page in pdf.pages:
        for a in page.obj.get("/Annots") or []:
            if isinstance(a, Dictionary):
                yield a


def _is_js(action: Any) -> bool:
    return isinstance(action, Dictionary) and action.get("/S") == Name.JavaScript


def _names(pdf: pikepdf.Pdf) -> Any:
    return pdf.Root.get("/Names")


def scrub(pdf: pikepdf.Pdf, *, info: bool, attachments: bool, scripts: bool) -> list[str]:
    notes: list[str] = []
    if info:
        removed = False
        for k in list(pdf.docinfo.keys()):
            if k != "/Title":
                del pdf.docinfo[k]
                removed = True
        if "/Metadata" in pdf.Root:
            del pdf.Root.Metadata
            removed = True
        for obj in _dicts(pdf):
            for k in HIDDEN_KEYS:
                if k in obj:
                    del obj[k]
                    removed = True
        for a in _annots(pdf):
            if a.get("/Subtype") != Name.Widget:
                for k in ("/T", "/M"):
                    if k in a:
                        del a[k]
                        removed = True
        if removed:
            notes.append("Removed author, software and dates.")
    if attachments:
        n = len(pdf.attachments)
        names = _names(pdf)
        if names is not None and "/EmbeddedFiles" in names:
            del names.EmbeddedFiles
        for page in pdf.pages:
            annots = page.obj.get("/Annots")
            if annots is None:
                continue
            keep = [a for a in annots if not (isinstance(a, Dictionary) and a.get("/Subtype") == Name.FileAttachment)]
            n += len(annots) - len(keep)
            page.obj.Annots = pikepdf.Array(keep)
        if "/AF" in pdf.Root:
            del pdf.Root.AF
        if n:
            notes.append(f"Removed {n} attachment{'s' if n != 1 else ''}.")
    if scripts:
        removed = False
        names = _names(pdf)
        if names is not None and "/JavaScript" in names:
            del names.JavaScript
            removed = True
        if _is_js(pdf.Root.get("/OpenAction")):
            del pdf.Root.OpenAction
            removed = True
        for obj in _dicts(pdf):
            if "/AA" in obj:
                del obj.AA
                removed = True
            if _is_js(obj.get("/A")):
                del obj.A
                removed = True
        if removed:
            notes.append("Removed scripts; form totals may no longer calculate.")
    return notes


def leftovers(pdf: pikepdf.Pdf, *, info: bool, attachments: bool, scripts: bool) -> list[str]:
    """What the user asked to remove but is still in the file. Empty means clean."""
    found: list[str] = []
    if info:
        extra = [k for k in pdf.docinfo.keys() if k != "/Title"]
        hidden = "/Metadata" in pdf.Root or any(k in o for o in _dicts(pdf) for k in HIDDEN_KEYS)
        authors = any(a.get("/Subtype") != Name.Widget and ("/T" in a or "/M" in a) for a in _annots(pdf))
        if extra or hidden or authors:
            found.append("Some hidden info is still in the file (author, software, dates or history).")
    if attachments:
        names = _names(pdf)
        if len(pdf.attachments) or (names is not None and "/EmbeddedFiles" in names) or any(
            a.get("/Subtype") == Name.FileAttachment for a in _annots(pdf)
        ):
            found.append("An attachment is still in the file.")
    if scripts:
        names = _names(pdf)
        if (
            (names is not None and "/JavaScript" in names)
            or _is_js(pdf.Root.get("/OpenAction"))
            or any("/AA" in o or _is_js(o.get("/A")) for o in _dicts(pdf))
        ):
            found.append("A script is still in the file.")
    return found
