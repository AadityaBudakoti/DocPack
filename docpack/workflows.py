"""Validate plans independently of the client. Keep document bytes out of saved presets."""
import io
import json
from pathlib import Path
import os
import secrets
import threading
import zipfile

from docpack.config import data_dir
from docpack.convert import convert, ROUTES, MAX_INPUT
from docpack.formats import MAX_RESULT, ARCHIVES, check_archive
from docpack.pdf_tools import stamp, compare, inspect_document, check_pdf, _render
from docpack.fsutil import sanitize_name, temp_path, discard_temp, fsync_file, promote, fingerprint

_LOCK = threading.Lock()


def extension(name):
    ext = Path(name).suffix.lower()[1:]
    return {"jpeg": "jpg", "htm": "html", "markdown": "md"}.get(ext, ext)


def validate(plan):
    if not isinstance(plan, dict) or not set(plan) <= {"source", "steps", "numbers", "start", "watermark", "template", "layout"}:
        raise ValueError("Invalid workflow settings.")
    current = plan.get("source")
    steps = plan.get("steps")
    if not isinstance(current, str) or current not in ROUTES or not isinstance(steps, list) or len(steps) > 4:
        raise ValueError("Choose a supported input and up to four conversion steps.")
    if not isinstance(plan.get("numbers", False), bool) or not isinstance(plan.get("watermark", ""), str):
        raise ValueError("Invalid PDF settings.")
    if len(plan.get("watermark","")) > 80 or type(plan.get("start", 1)) is not int or not 0 <= plan.get("start", 1) <= 999999:
        raise ValueError("Check the watermark or starting number.")
    if "layout" in plan and type(plan["layout"]) is not bool:
        raise ValueError("Invalid rendering choice.")
    if plan.get("template", "classic") not in ("classic", "navy", "paper"):
        raise ValueError("Unknown presentation theme.")
    for target in steps:
        if target not in ROUTES.get(current, ()):
            raise ValueError("This sequence contains an unsupported conversion.")
        current = target
    overlay = plan.get("numbers") or plan.get("watermark","").strip()
    if overlay and current != "pdf":
        raise ValueError("Watermarks and numbers require PDF output.")
    if not steps and not overlay:
        raise ValueError("Choose a conversion or PDF operation.")
    return current


def presets(action="list", name="", plan=None):
    with _LOCK:
        path = data_dir() / "workflows.json"
        saved = {}
        if path.exists():
            raw = json.loads(path.read_text(encoding="utf8"))
            if not isinstance(raw, dict):
                raise ValueError("The workflow settings file is invalid.")
            for label, value in raw.items():
                if not isinstance(label, str) or len(label) > 60:
                    raise ValueError("Invalid workflow name.")
                validate(value)
                saved[label] = value
        if action == "list":
            return saved
        if not isinstance(name,str) or not name.strip() or len(name)>60 or any(c in name for c in "\\/:\n\r"):
            raise ValueError("Enter a short workflow name without slashes.")
        name = name.strip()
        if action == "save":
            validate(plan)
            if name in saved:
                raise ValueError("That name is already in use.")
            if len(saved) >= 50:
                raise ValueError("Remove an unused workflow before saving another.")
            saved[name] = plan
        elif action == "remove":
            saved.pop(name, None)
        else:
            raise ValueError("Unknown workflow action.")
        tmp = path.with_suffix("." + secrets.token_hex(6) + ".tmp")
        try:
            tmp.write_text(json.dumps(saved, ensure_ascii=False), encoding="utf8")
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)
        return saved


def verify_result(data, kind):
    if not data or len(data)>MAX_RESULT:
        raise ValueError("Empty result or output over 96 MB.")
    if kind == "pdf":
        check_pdf(data)
    elif kind in ARCHIVES or kind == "zip":
        check_archive(data,kind)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if z.testzip():
                raise ValueError("The converted archive is damaged.")
    elif kind in ("png","jpg","webp"):
        from PIL import Image
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    elif kind == "json":
        json.loads(data)
    else:
        data.decode("utf-8")


def process(data, plan):
    validate(plan)
    if not 0 < len(data) <= MAX_INPUT:
        raise ValueError("Choose a nonempty file up to 64 MB.")
    source = plan["source"]
    for target in plan["steps"]:
        data = convert(data, source, target, template=plan.get("template","classic"), layout=plan.get("layout"))
        verify_result(data, target)
        source = target
    if plan.get("numbers") or plan.get("watermark","").strip():
        data = stamp(data, plan.get("watermark",""), plan.get("numbers",False), plan.get("start",1))
        verify_result(data,"pdf")
    return data


def execute(action, data, settings):
    if action == "revise":
        from docpack.revise import revise
        return revise(data, settings)
    if action == "edit":
        from docpack.editor import edit_pdf
        return edit_pdf(data, settings)
    if action in ("readiness", "scan-preview", "prepare"):
        from docpack.scans import handle
        return handle(action, data, settings)
    if action == "run":
        return process(data, settings)
    if action == "inspect" and len(data) <= MAX_INPUT:
        return inspect_document(data)
    if action == "compare":
        n = int(settings["split"])
        if not 0 < n <= MAX_INPUT or not 0 < len(data)-n <= MAX_INPUT:
            raise ValueError("Select two PDFs of up to 64 MB each.")
        return compare(data[:n], data[n:])
    if action == "preview":
        import pypdfium2 as pdfium
        with pdfium.PdfDocument(data) as doc:
            doc.init_forms()
            _, image, _ = _render(doc, 0)
            out = io.BytesIO()
            image.save(out, "PNG")
            return out.getvalue()
    raise ValueError("Unsupported document operation.")


def save_result(folder, name, data):
    folder.mkdir(parents=True, exist_ok=True)
    tmp = temp_path(folder, secrets.token_hex(6))
    try:
        with tmp.open("xb") as stream:
            stream.write(data)
        fsync_file(tmp)
        return promote(tmp, folder, sanitize_name(name))
    finally:
        discard_temp(tmp)


def batch(pool, source, dest, plan, recursive):
    source, dest = source.resolve(), dest.resolve()
    validate(plan)
    if not source.is_dir() or source.is_relative_to(dest):
        raise ValueError("Use a source folder and a separate output folder.")
    files = []
    for path in source.rglob("*") if recursive else source.glob("*"):
        if path.is_symlink() or not path.is_file() or extension(path.name) != plan["source"]:
            continue
        real = path.resolve()
        if not real.is_relative_to(source) or real.is_relative_to(dest):
            continue
        files.append(path)
        if len(files)>1000:
            raise ValueError("Select up to 1,000 files per batch.")
    if not files:
        raise ValueError("No matching files found.")
    errors = 0
    for path in sorted(files):
        try:
            before = fingerprint(path)
            if before.size > MAX_INPUT:
                raise ValueError("Over 64 MB.")
            data = pool.run(process, path.read_bytes(), plan)
            if fingerprint(path) != before:
                raise ValueError("The source changed during conversion.")
            folder = (dest / path.relative_to(source).parent).resolve()
            if not folder.is_relative_to(dest):
                raise ValueError("Unsafe destination.")
            print(save_result(folder, path.stem + "." + validate(plan), data))
        except Exception as exc:
            errors += 1
            print(f"{path.name}: {exc}")
    return int(bool(errors))
