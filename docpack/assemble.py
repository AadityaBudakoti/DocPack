"""Builds one output PDF from a list of pages. Runs inside a worker process.

Two strategies, chosen automatically:

* **Edit a copy** — every page comes from one PDF, each at most once. The source is opened
  in memory, pages are removed/reordered/rotated, and a new file is written. Form fields,
  bookmarks, links and named destinations keep working; anything pointing at a removed page
  is pruned.
* **Merge** — pages from several PDFs and/or images. Pages are copied losslessly into a new
  document. Form fields are flattened (they'd collide), internal links are re-pointed,
  and each source gets a bookmark with its own bookmarks nested under it.

Page content streams and images are never re-encoded; rotation only changes /Rotate.
The original files are only ever read.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any

from docpack.fsutil import long_path
from docpack.images import add_image_page

GOTO_KEY = "/DocPackGoto"


@dataclass
class BuildResult:
    pages: list[dict[str, Any]]                     # per output page: what the check compares against
    notes: list[str] = field(default_factory=list)
    expected_widgets: int = 0
    forms_kept: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {"pages": self.pages, "notes": self.notes, "expected_widgets": self.expected_widgets, "forms_kept": self.forms_kept}


# ---- destinations ----------------------------------------------------------------
def _named_dest(pdf: Any, name: Any) -> Any:
    import pikepdf

    key = str(name)
    root = pdf.Root
    dests = root.get("/Dests")
    if dests is not None and isinstance(name, pikepdf.Name):
        d = dests.get(key)
        if d is not None:
            return d.get("/D", d) if isinstance(d, pikepdf.Dictionary) else d
    names = root.get("/Names")
    if names is not None and names.get("/Dests") is not None:
        try:
            tree = pikepdf.NameTree(names.Dests)
            k = key[1:] if key.startswith("/") else key
            if k in tree:
                d = tree[k]
                return d.get("/D", d) if isinstance(d, pikepdf.Dictionary) else d
        except Exception:
            return None
    return None


def resolve_dest(pdf: Any, dest: Any) -> Any:
    """The page dictionary a destination points at, or None."""
    import pikepdf

    if dest is None:
        return None
    if isinstance(dest, (pikepdf.Name, pikepdf.String)) or isinstance(dest, str):
        dest = _named_dest(pdf, dest)
        if dest is None:
            return None
    if isinstance(dest, pikepdf.Dictionary):
        dest = dest.get("/D")
    if isinstance(dest, pikepdf.Array) and len(dest) > 0:
        first = dest[0]
        if isinstance(first, pikepdf.Dictionary) and first.get("/Type") == pikepdf.Name.Page:
            return first
        if isinstance(first, int):
            try:
                return pdf.pages[int(first)].obj
            except IndexError:
                return None
    return None


def _link_target(pdf: Any, annot: Any) -> tuple[bool, Any]:
    """(is an internal link, target page dict or None)."""
    import pikepdf

    if annot.get("/Subtype") != pikepdf.Name.Link:
        return False, None
    if annot.get("/Dest") is not None:
        return True, resolve_dest(pdf, annot.Dest)
    a = annot.get("/A")
    if a is not None and a.get("/S") == pikepdf.Name.GoTo:
        return True, resolve_dest(pdf, a.get("/D"))
    return False, None


def _walk_fields(fields: Any, out: list[Any], depth: int = 0) -> None:
    if fields is None or depth > 32:
        return
    for f in list(fields):
        out.append(f)
        if f.get("/Kids") is not None:
            _walk_fields(f.Kids, out, depth + 1)


def count_widgets(pdf: Any) -> int:
    import pikepdf

    n = 0
    for p in pdf.pages:
        for a in p.obj.get("/Annots") or []:
            if a.get("/Subtype") == pikepdf.Name.Widget:
                n += 1
    return n


def _open(path: str, password: str | None):
    import pikepdf

    return pikepdf.open(long_path(path), password=password or "")


def _strip_signature(pdf: Any) -> None:
    """Keep how a signed PDF looks, drop the (now invalid) digital signature."""
    pdf.flatten_annotations("all")
    if pdf.Root.get("/Perms") is not None:
        del pdf.Root["/Perms"]
    if pdf.Root.get("/AcroForm") is not None:
        del pdf.Root["/AcroForm"]


def _name(path: str) -> str:
    return os.path.splitext(os.path.basename(path))[0]


# ---- strategy 1: edit a copy of one PDF ----------------------------------------
def _prune_outline(pdf: Any, keep: set[tuple[int, int]]) -> int:
    removed = 0

    def walk(items: list[Any]) -> list[Any]:
        nonlocal removed
        out = []
        for it in items:
            it.children[:] = walk(list(it.children))
            target = resolve_dest(pdf, it.destination) if it.destination is not None else None
            if it.destination is None and it.action is not None:
                target = resolve_dest(pdf, it.action.get("/D")) if it.action.get("/S") == "/GoTo" else None
            dead = target is not None and target.objgen not in keep
            if dead and not it.children:
                removed += 1
                continue
            if dead:
                it.destination = it.children[0].destination  # point the heading at its first surviving child
                it.action = None
            out.append(it)
        return out

    with pdf.open_outline() as ol:
        ol.root[:] = walk(list(ol.root))
    return removed


def _prune_named_dests(pdf: Any, keep: set[tuple[int, int]]) -> None:
    import pikepdf

    names = pdf.Root.get("/Names")
    if names is not None and names.get("/Dests") is not None:
        try:
            tree = pikepdf.NameTree(names.Dests)
            for k in list(tree.keys()):
                tgt = resolve_dest(pdf, tree[k])
                if tgt is not None and tgt.objgen not in keep:
                    del tree[k]
        except Exception:
            pass
    dests = pdf.Root.get("/Dests")
    if dests is not None:
        for k in list(dests.keys()):
            tgt = resolve_dest(pdf, dests[k])
            if tgt is not None and tgt.objgen not in keep:
                del dests[k]


def _prune_fields(pdf: Any, keep: set[tuple[int, int]]) -> None:
    import pikepdf

    acro = pdf.Root.get("/AcroForm")
    if acro is None or acro.get("/Fields") is None:
        return

    def alive(node: Any, depth: int = 0) -> bool:
        if depth > 32:
            return True
        kids = node.get("/Kids")
        if kids is not None and len(kids) and not (node.get("/Subtype") == pikepdf.Name.Widget):
            survivors = pikepdf.Array([k for k in kids if alive(k, depth + 1)])
            node.Kids = survivors
            return len(survivors) > 0
        p = node.get("/P")
        return p is None or p.objgen in keep

    acro.Fields = pikepdf.Array([f for f in acro.Fields if alive(f)])


def _edit_copy(spec: dict[str, Any], out_path: str) -> BuildResult:
    import pikepdf

    items = spec["pages"]
    sid = items[0]["src"]
    src = spec["sources"][sid]
    pdf = _open(src["path"], src.get("password"))
    notes: list[str] = []
    name = _name(src["path"])
    with pdf:
        flags = set(src.get("flags", []))
        if "signed" in flags:
            _strip_signature(pdf)
            notes.append(f"{name}: the digital signature was removed (it can't survive changes). How it looks is kept.")
        total = len(pdf.pages)
        order = [it["index"] for it in items]
        all_in_order = order == list(range(total))
        objs = [pdf.pages[i].obj for i in range(total)]
        keep = {objs[i].objgen for i in order}

        # rotations first (indexes are still the original ones)
        for it in items:
            pg = pdf.pages[it["index"]]
            if it.get("rotate", 0) % 360:
                pg.obj.Rotate = (int(pg.obj.get("/Rotate", 0)) + int(it["rotate"])) % 360

        if not all_in_order:
            # links to pages that won't be there
            dropped_links = 0
            for i in order:
                page = objs[i]
                annots = page.get("/Annots")
                if annots is None:
                    continue
                survivors = []
                for a in annots:
                    internal, target = _link_target(pdf, a)
                    if internal and target is not None and target.objgen not in keep:
                        dropped_links += 1
                        continue
                    survivors.append(a)
                if len(survivors) != len(annots):
                    page.Annots = pikepdf.Array(survivors)
            removed_marks = _prune_outline(pdf, keep)
            _prune_named_dests(pdf, keep)
            _prune_fields(pdf, keep)
            # remove pages not kept (highest index first), then put the rest in order
            for i in range(total - 1, -1, -1):
                if objs[i].objgen not in keep:
                    del pdf.pages[i]
            for j, i in enumerate(order):
                cur = next(k for k, p in enumerate(pdf.pages) if p.objgen == objs[i].objgen)
                if cur != j:
                    pg = pdf.pages[cur]
                    del pdf.pages[cur]
                    pdf.pages.insert(j, pg)
            root = pdf.Root
            if root.get("/StructTreeRoot") is not None:
                del root["/StructTreeRoot"]
                if root.get("/MarkInfo") is not None:
                    del root["/MarkInfo"]
                notes.append(f"{name}: accessibility tags were removed because pages were removed or reordered.")
            if root.get("/PageLabels") is not None:
                del root["/PageLabels"]
                notes.append(f"{name}: custom page numbers (like i, ii, iii) were dropped.")
            if dropped_links:
                notes.append(f"{name}: {dropped_links} link(s) to pages you left out were removed.")
            if removed_marks:
                notes.append(f"{name}: {removed_marks} bookmark(s) to pages you left out were removed.")
        if pdf.is_encrypted:
            notes.append(f"{name}: the new file is not password-protected. (Encrypting output comes in a later version.)")
        widgets = count_widgets(pdf)
        pdf.docinfo["/Producer"] = "DocPack"
        pdf.save(long_path(out_path), encryption=False, object_stream_mode=pikepdf.ObjectStreamMode.generate)
    pages = [{"kind": "pdf", "src": sid, "index": it["index"], "rotate": int(it.get("rotate", 0)) % 360, "flattened": "signed" in flags} for it in items]
    return BuildResult(pages, notes, widgets, forms_kept=widgets > 0)


# ---- strategy 2: merge -------------------------------------------------------------
def _merge(spec: dict[str, Any], out_path: str) -> BuildResult:
    import pikepdf
    from pikepdf import Name, OutlineItem

    items = spec["pages"]
    sources = spec["sources"]
    opts = spec.get("options", {})
    notes: list[str] = []
    order: list[str] = []  # sources in order of first appearance
    for it in items:
        if it["src"] not in order:
            order.append(it["src"])
    ordinal = {sid: n for n, sid in enumerate(order)}

    opened: dict[str, Any] = {}
    flattened: set[str] = set()
    outlines: dict[str, list[tuple[str, int | None, list]]] = {}
    out = pikepdf.new()
    try:
        for sid in order:
            src = sources[sid]
            if src["kind"] != "pdf":
                continue
            pdf = _open(src["path"], src.get("password"))
            opened[sid] = pdf
            flags = set(src.get("flags", []))
            name = _name(src["path"])
            page_index = {p.objgen: i for i, p in enumerate(pdf.pages)}

            # read bookmarks before anything is changed
            def read(items_: Any, depth: int = 0) -> list:
                res = []
                for it in items_:
                    tgt = resolve_dest(pdf, it.destination) if it.destination is not None else None
                    if tgt is None and it.action is not None and it.action.get("/S") == "/GoTo":
                        tgt = resolve_dest(pdf, it.action.get("/D"))
                    res.append((str(it.title), page_index.get(tgt.objgen) if tgt is not None else None, read(it.children, depth + 1) if depth < 16 else []))
                return res

            try:
                with pdf.open_outline() as ol:
                    outlines[sid] = read(ol.root)
            except Exception:
                outlines[sid] = []

            # internal links -> markers that survive copying
            for p in pdf.pages:
                for a in p.obj.get("/Annots") or []:
                    internal, target = _link_target(pdf, a)
                    if not internal:
                        continue
                    a[GOTO_KEY] = pikepdf.Array([ordinal[sid], page_index.get(target.objgen, -1) if target is not None else -1])
                    for k in ("/Dest", "/A"):
                        if a.get(k) is not None:
                            del a[k]

            if "signed" in flags:
                _strip_signature(pdf)
                flattened.add(sid)
                notes.append(f"{name}: the digital signature was removed (merging creates a new document). How it looks is kept.")
            elif "forms" in flags and pdf.Root.get("/AcroForm") is not None:
                pdf.flatten_annotations("all")
                if pdf.Root.get("/AcroForm") is not None:
                    del pdf.Root["/AcroForm"]
                flattened.add(sid)
                notes.append(f"{name}: form fields were made part of the page so they can't clash with other files' fields.")
            if "tagged" in flags:
                notes.append(f"{name}: accessibility tags weren't carried into the merged file.")
            if "page_labels" in flags:
                notes.append(f"{name}: custom page numbers (like i, ii, iii) were dropped.")
            if pdf.is_encrypted:
                notes.append(f"{name}: the new file is not password-protected. (Encrypting output comes in a later version.)")

        first_out: dict[str, int] = {}
        placed: dict[tuple[int, int], int] = {}
        pages_meta: list[dict[str, Any]] = []
        for k, it in enumerate(items):
            sid = it["src"]
            src = sources[sid]
            rot = int(it.get("rotate", 0)) % 360
            if src["kind"] == "pdf":
                out.pages.append(opened[sid].pages[it["index"]])
                pg = out.pages[-1]
                pg.obj.Rotate = (int(pg.obj.get("/Rotate", 0)) + rot) % 360
                placed.setdefault((ordinal[sid], it["index"]), k)
                pages_meta.append({"kind": "pdf", "src": sid, "index": it["index"], "rotate": rot, "flattened": sid in flattened})
            else:
                pg = add_image_page(out, src["path"], it["index"], opts.get("image_page", "a4"))
                if rot:
                    pg.obj.Rotate = (int(pg.obj.get("/Rotate", 0)) + rot) % 360
                pages_meta.append({"kind": "image", "src": sid, "index": it["index"], "rotate": rot})
            first_out.setdefault(sid, k)

        # re-point internal links; drop ones whose target page isn't in the output
        dropped = 0
        for pg in out.pages:
            annots = pg.obj.get("/Annots")
            if annots is None:
                continue
            keep_annots = []
            for a in annots:
                marker = a.get(GOTO_KEY)
                if marker is None:
                    keep_annots.append(a)
                    continue
                tgt = placed.get((int(marker[0]), int(marker[1])))
                del a[GOTO_KEY]
                if tgt is None:
                    dropped += 1
                    continue
                a.Dest = pikepdf.Array([out.pages[tgt].obj, Name.Fit])
                keep_annots.append(a)
            if len(keep_annots) != len(annots):
                pg.obj.Annots = pikepdf.Array(keep_annots)
        if dropped:
            notes.append(f"{dropped} link(s) to pages that aren't in the new file were removed.")

        if opts.get("bookmarks", True):
            def build(entries: list, sid: str) -> list[Any]:
                res = []
                for title, idx, kids in entries:
                    children = build(kids, sid)
                    tgt = placed.get((ordinal[sid], idx)) if idx is not None else None
                    if tgt is None and not children:
                        continue
                    item = OutlineItem(title, tgt if tgt is not None else 0)
                    if tgt is None:
                        item.destination = children[0].destination
                    item.children.extend(children)
                    res.append(item)
                return res

            with out.open_outline() as ol:
                for sid in order:
                    top = OutlineItem(_name(sources[sid]["path"]) or "Document", first_out[sid])
                    top.children.extend(build(outlines.get(sid, []), sid))
                    ol.root.append(top)

        out.docinfo["/Producer"] = "DocPack"
        out.save(long_path(out_path), object_stream_mode=pikepdf.ObjectStreamMode.generate)
        widgets = count_widgets(out)
    finally:
        for pdf in opened.values():
            pdf.close()
        out.close()
    return BuildResult(pages_meta, notes, widgets, forms_kept=False)


def choose_strategy(spec: dict[str, Any]) -> str:
    items = spec["pages"]
    srcs = {it["src"] for it in items}
    if len(srcs) != 1:
        return "merge"
    sid = next(iter(srcs))
    if spec["sources"][sid]["kind"] != "pdf":
        return "merge"
    idx = [it["index"] for it in items]
    return "edit" if len(idx) == len(set(idx)) else "merge"


def build(spec: dict[str, Any], out_path: str) -> dict[str, Any]:
    """Entry point used by the worker. `spec` = {pages, sources, options}."""
    if not spec.get("pages"):
        raise ValueError("No pages to write.")
    result = _edit_copy(spec, out_path) if choose_strategy(spec) == "edit" else _merge(spec, out_path)
    return result.to_dict()
