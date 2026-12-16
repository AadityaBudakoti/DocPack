"""Bounded table conversions. Do not evaluate spreadsheet expressions."""
import csv
import io
import json
import math
from datetime import date, time

MAX_CELLS = 200000


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("JSON keys must be unique.")
        result[key] = value
    return result


def _rows(data, source):
    if source == "xlsx":
        from openpyxl import load_workbook
        book = load_workbook(io.BytesIO(data), read_only=True, keep_links=False)
        try:
            if len(book.worksheets) != 1:
                raise ValueError("Export one worksheet at a time. This workbook has multiple sheets.")
            sheet = book.worksheets[0]
            if sheet.sheet_state != "visible":
                raise ValueError("The worksheet is hidden.")
            if (sheet.max_row or 1)*(sheet.max_column or 1) > MAX_CELLS:
                raise ValueError("This worksheet exceeds 200,000 cells.")
            for row in sheet.iter_rows():
                if any(c.data_type == "f" for c in row):
                    raise ValueError("Replace formulas with values before converting this worksheet.")
                yield [c.value.isoformat() if isinstance(c.value, (date, time)) else c.value for c in row]
        finally:
            book.close()
    elif source == "json":
        records = json.loads(data.decode("utf-8-sig"), object_pairs_hook=_unique)
        if not isinstance(records, list) or not records or not all(isinstance(x, dict) for x in records):
            raise ValueError("Use a nonempty JSON array of objects.")
        headers = list(records[0])
        yield headers
        for record in records:
            if record.keys() != records[0].keys() or any(isinstance(x, (dict, list)) for x in record.values()):
                raise ValueError("Use flat JSON records with the same keys in every row.")
            yield [record[k] for k in headers]
    else:
        yield from csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""),
                              delimiter="\t" if source == "tsv" else ",", strict=True)


def table(data, source, target):
    rows = []
    for row in _rows(data, source):
        if not row:
            continue
        if len(row) > 16384 or (len(rows)+1)*len(row) > MAX_CELLS:
            raise ValueError("Keep tables under 200,000 cells and 16,384 columns.")
        if rows and len(rows[0]) != len(row):
            raise ValueError("Every row needs the same number of columns.")
        if any(isinstance(v, float) and not math.isfinite(v) for v in row):
            raise ValueError("Numbers must be finite.")
        rows.append(row)
    if not rows:
        raise ValueError("No rows found.")
    if target == "json":
        keys = rows[0]
        if len(rows) < 2 or not all(isinstance(k, str) and k.strip() for k in keys) or len(set(keys)) != len(keys):
            raise ValueError("JSON requires unique text headers and at least one data row.")
        return json.dumps([dict(zip(keys, r)) for r in rows[1:]], ensure_ascii=False, indent=2).encode()
    if target == "xlsx":
        return workbook([("Data", rows)])
    if target == "md":
        def line(row):
            values = [str(v if v is not None else "").replace("|", "\\|").replace("\n","<br>") for v in row]
            return "| " + " | ".join(values) + " |"
        return "\n".join([line(rows[0]), line(["---"]*len(rows[0])), *map(line, rows[1:])]).encode()
    if target == "pdf":
        from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib.pagesizes import A4, landscape
        from xml.sax.saxutils import escape
        if len(rows[0]) > 12 or len(rows) > 5000:
            raise ValueError("Printable tables support 12 columns and 5,000 rows.")
        style = getSampleStyleSheet()["BodyText"]
        style.fontSize = 9
        out = io.BytesIO()
        pdf = SimpleDocTemplate(out, pagesize=landscape(A4), leftMargin=36, rightMargin=36)
        lines = []
        for row in rows:
            values = [str(v if v is not None else "") for v in row]
            if any(not v.isascii() for v in values):
                raise ValueError("Use XLSX to preserve non-ASCII characters in this table.")
            lines.append([Paragraph(escape(v), style) for v in values])
        t = Table(lines, colWidths=[(pdf.width-15)/len(rows[0])]*len(rows[0]), repeatRows=1)
        from reportlab.lib import colors
        t.setStyle(TableStyle([("GRID",(0,0),(-1,-1),.3,colors.lightgrey),
                                ("BACKGROUND",(0,0),(-1,0),colors.whitesmoke)]))
        pdf.build([t])
        return out.getvalue()
    out = io.StringIO(newline="")
    writer = csv.writer(out, delimiter="\t" if target == "tsv" else ",")
    for row in rows:
        writer.writerow(["'" + v if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@"))
                         else v for v in row])
    return out.getvalue().encode()


def workbook(tables):
    import xlsxwriter
    out = io.BytesIO()
    if not tables:
        raise ValueError("No ruled tables found. Try a PDF with selectable text and visible cell borders.")
    with xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_urls": False, "strings_to_formulas": False}) as book:
        header = book.add_format({"bold": True, "bg_color": "#DEF0EF"})
        for name, rows in tables:
            sheet = book.add_worksheet(name)
            sheet.freeze_panes(1, 0)
            sheet.set_column(0, max(map(len, rows))-1, 20)
            for i, row in enumerate(rows):
                for j, value in enumerate(row):
                    if isinstance(value, int) and abs(value) >= 10**15:
                        value = str(value)
                    if sheet.write(i,j,value,header if not i else None) != 0:
                        raise ValueError("A row or cell exceeds Excel's limits.")
    return out.getvalue()


def extract_tables(data):
    import pdfplumber
    tables = []
    count = 0
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for i, page in enumerate(pdf.pages, 1):
            for j, rows in enumerate(page.extract_tables(), 1):
                count += sum(map(len, rows))
                if count > MAX_CELLS or len(tables) >= 200:
                    raise ValueError("Split the PDF into smaller groups of tables.")
                if rows:
                    tables.append((f"Page {i} Table {j}", rows))
            page.close()
    return workbook(tables)
