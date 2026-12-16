"""Conservative edits to standard PDF fields, simple text runs and page boundaries."""
import io
import json

import pikepdf as p
from pikepdf.form import (CheckboxField, ChoiceField, Form, RadioButtonGroup,
                          TextField, ExtendedAppearanceStreamGenerator)
from reportlab.pdfbase.pdfmetrics import stringWidth

from docpack.pdf_tools import check_pdf
from docpack.formats import MAX_RESULT


def fields(pdf, updates=None):
    result = []
    if "/AcroForm" not in pdf.Root:
        return result
    form = Form(pdf, generate_appearances=ExtendedAppearanceStreamGenerator)
    for key, field in form.items():
        if not isinstance(field, (TextField, CheckboxField, RadioButtonGroup, ChoiceField)) or field.is_read_only:
            continue
        options = []
        if isinstance(field, TextField):
            if field.is_password or field.is_file_select or field.is_rich_text:
                continue
            kind = "multi" if field.is_multiline else "text"
            value = str(field.value or "")
        elif isinstance(field, CheckboxField):
            kind, value = "check", field.checked
        elif isinstance(field, RadioButtonGroup):
            kind, value = "radio", str(field.value)
            options = sorted((str(x), str(x)[1:]) for x in field.states)
        else:
            if field.is_multiselect:
                continue
            kind, value = "choice", str(field.value or "")
            options = [(str(x.export_value), str(x.display_value)) for x in field.options]
        if updates and key in updates:
            new = updates[key]
            if field.is_required and not new:
                raise ValueError("Required field: " + key)
            if kind == "check":
                if type(new) is not bool:
                    raise ValueError("Invalid checkbox.")
                field.checked = new
            elif options and new not in dict(options):
                raise ValueError("Invalid option for " + key)
            else:
                if not isinstance(new, str) or len(new) > 10000:
                    raise ValueError("Invalid field value.")
                field.value = p.Name(new) if kind == "radio" else new
        result.append(dict(key=key, kind=kind, value=value, options=options, required=field.is_required))
    if updates and set(updates).difference(f["key"] for f in result):
        raise ValueError("Some fields cannot be edited.")
    return result


def replace(page, pdf, old, new):
    if not old.strip() or old == new or not all(s.isascii() and (not s or s.isprintable()) for s in (old, new)):
        raise ValueError("Use distinct, single-line ASCII strings.")
    fonts = page.resources.get("/Font", {})
    stream = list(p.parse_content_stream(page))
    active = None
    stack = []
    hits = 0
    for index, (args, op) in enumerate(stream):
        op = str(op)
        if op == "q":
            stack.append(active)
        elif op == "Q":
            active = stack.pop() if stack else None
        elif op == "Tf":
            active = None
            font = fonts.get(str(args[0]))
            if font is not None and str(font.get("/Encoding", "/StandardEncoding")) in ("/WinAnsiEncoding", "/StandardEncoding"):
                name = str(font.get("/BaseFont", ""))[1:]
                if name in ("Helvetica","Helvetica-Bold","Helvetica-Oblique","Helvetica-BoldOblique",
                            "Courier","Courier-Bold","Courier-Oblique","Courier-BoldOblique",
                            "Times-Roman","Times-Italic","Times-Bold","Times-BoldItalic") and "/ToUnicode" not in font and "/FontDescriptor" not in font:
                    active = name
        elif active and op in ("Tj", "TJ", "'", '"'):
            args = list(args)
            parts = args[0] if op == "TJ" else args
            for i, obj in enumerate(parts):
                if not isinstance(obj, p.String) or old.encode() not in bytes(obj):
                    continue
                if stringWidth(new, active, 12) > stringWidth(old, active, 12)+.01:
                    raise ValueError("Replacement is wider than the original. Choose shorter text.")
                hits += bytes(obj).count(old.encode())
                parts[i] = p.String(bytes(obj).replace(old.encode(), new.encode()))
            stream[index] = p.ContentStreamInstruction(args, p.Operator(op))
    if hits:
        page.Contents = pdf.make_stream(p.unparse_content_stream(stream))
    return hits


def crop(page, margins):
    if len(margins) != 4 or not all(type(v) in (int, float) and 0 <= v <= 90 for v in margins):
        raise ValueError("Check crop percentages.")
    turns = (int(page.obj.get("/Rotate", 0)) // 90) % 4
    left, top, right, bottom = (margins[turns:] + margins[:turns])
    if left+right > 95 or top+bottom > 95:
        raise ValueError("Leave at least 5% of each dimension.")
    x, y, r, t = map(float, page.cropbox)
    w, h = (r-x)/100, (t-y)/100
    page.cropbox = [x+w*left, y+h*bottom, r-w*right, t-h*top]


def revise(data, plan):
    check_pdf(data, edit=True)
    mode = plan["mode"]
    with p.open(io.BytesIO(data)) as pdf:
        count = len(pdf.pages)
        if mode == "fields":
            return json.dumps(fields(pdf)).encode()
        if mode == "fill":
            fields(pdf, plan["values"])
        elif mode in ("crop", "replace"):
            hits = 0
            for i, page in enumerate(pdf.pages):
                if plan.get("page") not in (None, i):
                    continue
                if mode == "crop":
                    crop(page, plan["margins"])
                    hits += 1
                else:
                    hits += replace(page, pdf, plan["old"], plan["new"])
            if not hits:
                raise ValueError("No supported matches. Scans, embedded fonts and split text runs cannot be replaced.")
        elif mode != "repair":
            raise ValueError("Unknown edit.")
        output = io.BytesIO()
        pdf.save(output, compress_streams=True)
    if output.tell() > MAX_RESULT:
        raise ValueError("Result exceeds the file size limit.")
    with p.open(output, attempt_recovery=False) as check:
        if len(check.pages) != count or check.check_pdf_syntax():
            raise ValueError("The edited file failed validation.")
        if mode == "fill":
            saved = {f["key"]:f["value"] for f in fields(check)}
            if any(saved.get(k) != v for k,v in plan["values"].items()):
                raise ValueError("Field values could not be verified.")
    return output.getvalue()
