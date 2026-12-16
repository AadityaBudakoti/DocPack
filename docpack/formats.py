"""Conversion routes and bounds shared by CLI and UI."""
import io
import json
import os
from pathlib import Path
import subprocess
import zipfile


DOCUMENTS = {"md": "gfm", "html": "html", "docx": "docx", "epub": "epub",
             "tex": "latex", "odt": "odt", "rst": "rst"}
TABLES = ("xlsx", "csv", "tsv", "json")
ARCHIVES = {"docx", "pptx", "xlsx", "epub", "odt"}
MAX_RESULT = 96*1024*1024


def expand(routes):
    for key in DOCUMENTS:
        routes[key] = tuple(dict.fromkeys((*routes.get(key, ()), "pdf", "txt",
                                           *(x for x in DOCUMENTS if x != key))))
    for key in TABLES:
        routes[key] = tuple(x for x in (*TABLES, "md", "pdf") if x != key)
    routes["pdf"] += ("docx", "xlsx", "zip")
    routes["pptx"] += ("docx",)
    routes["txt"] += ("docx", "html", "epub")
    routes["docx"] += ("pptx",)


def check_archive(data, source):
    if source not in ARCHIVES:
        return
    required = {"docx": "word/document.xml", "xlsx": "xl/workbook.xml",
                "pptx": "ppt/presentation.xml", "epub": "META-INF/container.xml", "odt": "content.xml"}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 10000 or sum(x.file_size for x in entries) > 192*1024**2:
            raise ValueError("Archive is too large after unpacking.")
        if required[source] not in archive.namelist():
            raise ValueError("The contents do not match the selected file format.")
        seen = set()
        for entry in entries:
            name = entry.filename.replace("\\","/").lower()
            if (name.startswith("/") or ".." in name.split("/") or ":" in name or name in seen
                    or entry.flag_bits & 1 or name.endswith("vbaproject.bin")):
                raise ValueError("Protected, ambiguous or macro-enabled archives are unsupported.")
            seen.add(name)


def _pandoc(data, source, target):
    # Resolve only the bundled executable, never a command supplied by a workflow.
    import pypandoc
    exe = Path(pypandoc.__file__).parent / "files" / ("pandoc.exe" if os.name == "nt" else "pandoc")
    if not exe.is_file():
        raise ValueError("The bundled document converter is missing.")
    args = [str(exe), "--sandbox", "--wrap=none", "-f", source, "-t", target, "-o", "-"]
    if target == "html":
        args.append("--standalone")
    result = subprocess.run(args, input=data, capture_output=True, timeout=45,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode or not result.stdout or len(result.stdout) > MAX_RESULT:
        raise ValueError("Could not convert this document. Check its format and contents.")
    return result.stdout


def _inert(node):
    # Drop embedded markup and resource references before writing a new format.
    if isinstance(node, list):
        return [_inert(x) for x in node]
    if not isinstance(node, dict):
        return node
    kind = node.get("t")
    if kind == "RawBlock":
        return {"t":"Para", "c":[]}
    if kind == "RawInline":
        return {"t":"Str", "c":""}
    if kind in ("Image", "Link"):
        return {"t":"Span", "c":[["", [], []], _inert(node["c"][1])]}
    if kind in ("Span", "Div", "Code", "CodeBlock", "Table", "Figure"):
        node["c"][0] = ["", [], []]
    if kind == "Header":
        node["c"][1] = ["", [], []]
    return {k: _inert(v) for k,v in node.items()}


def document(data, source, target):
    if source == "txt":
        data = data.decode("utf-8-sig").replace("\\","\\\\").encode()
    doc = json.loads(_pandoc(data, DOCUMENTS.get(source, "gfm"), "json"))
    doc["meta"] = {}
    doc["blocks"] = _inert(doc["blocks"])
    if not doc["blocks"]:
        raise ValueError("No convertible content found.")
    result = _pandoc(json.dumps(doc).encode(), "json", DOCUMENTS.get(target, "plain"))
    if target == "html":
        result = result.replace(b"<head>", b"""<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">""", 1)
    return result


def pdf_markdown(data):
    import pdfplumber
    pages = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for i, page in enumerate(pdf.pages,1):
            lines = [f"## Page {i}"]
            regions = page.find_tables()
            blocks = []
            for t in regions:
                rows = t.extract()
                if not rows:
                    continue
                text = []
                for index, row in enumerate(rows):
                    text.append("| " + " | ".join((v or "").replace("\n"," ").replace("|",r"\|") for v in row) + " |")
                    if not index:
                        text.append("| " + " | ".join(["---"]*len(row)) + " |")
                blocks.append((t.bbox[1], "\n".join(text)))
            sizes = sorted(c["size"] for c in page.chars if c.get("size"))
            normal = sizes[len(sizes)//2] if sizes else 12
            for line in page.extract_text_lines():
                if any(t.bbox[1] <= line["top"] <= t.bbox[3] and
                       t.bbox[0] <= line["x0"] <= t.bbox[2] for t in regions):
                    continue
                title = line["chars"] and line["chars"][0]["size"] >= normal*1.3
                blocks.append((line["top"], ("### " if title else "") + line["text"]))
            lines.extend(text for _,text in sorted(blocks))
            pages.append("\n\n".join(lines))
            page.close()
    if not any("\n" in p for p in pages):
        raise ValueError("No selectable text found. Run OCR first.")
    return "\n\n---\n\n".join(pages).encode()


def page_images(data):
    import pypdfium2 as pdfium
    from docpack.pdf_tools import _render
    out = io.BytesIO()
    with pdfium.PdfDocument(data) as doc, zipfile.ZipFile(out, "w") as archive:
        doc.init_forms()
        notes = []
        for i in range(len(doc)):
            _, image, text = _render(doc, i)
            notes.append(f"## Page {i+1}\n\n![Page {i+1}](page-{i+1:04d}.png)\n\n{text.strip()}")
            with archive.open(f"page-{i+1:04d}.png","w") as entry:
                image.save(entry, "PNG")
            if out.tell() > MAX_RESULT:
                raise ValueError("Split the document before exporting page images.")
        archive.writestr("document.md", "\n\n".join(notes).encode())
    return out.getvalue()
