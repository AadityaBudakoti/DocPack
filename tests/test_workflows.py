import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from zipfile import ZipFile

import pikepdf
import pypdfium2 as pdfium
from reportlab.pdfgen.canvas import Canvas

from docpack.convert import convert
from docpack.pdf_tools import stamp, compare, inspect_document
from docpack.workflows import process, presets, validate, batch, save_result


def pages(*titles):
    data = io.BytesIO()
    canvas = Canvas(data, pagesize=(350,450))
    for text in titles:
        canvas.drawString(48,300,text)
        canvas.showPage()
    canvas.save()
    return data.getvalue()


class Conversion(TestCase):
    def test_edited_text(self):
        src = pages("Letter", "Page Two")
        word = process(src, {"source":"pdf","steps":["docx"]})
        self.assertIn(b"Page Two", convert(word, "docx","md"))
        with ZipFile(io.BytesIO(convert(src,"pdf","zip"))) as z:
            self.assertEqual(z.namelist(), ["page-0001.png","page-0002.png","document.md"])

    def test_offline_document_formats(self):
        for kind in ("docx","odt","tex","epub","html","rst"):
            with self.subTest(kind=kind):
                output = convert(b"# Invoice\n\nOrder number", "md", kind)
                self.assertIn(b"Invoice", convert(output,kind,"txt"))
        html = convert(b"# Heading\n\n<script>alert(1)</script>\n\n![test](file:///tmp/test)", "md","html")
        self.assertNotIn(b"file://",html)
        self.assertNotIn(b"alert(1)",html)

    def test_malformed_archive(self):
        data = io.BytesIO()
        with ZipFile(data,"w") as z:
            z.writestr("word/document.xml","test")
            z.writestr("../outside","")
        with self.assertRaises(ValueError):
            convert(data.getvalue(),"docx","md")

    def test_spreadsheets(self):
        raw = b'ID,Name\n001,"Doe, John"\n002,=2+3\n'
        book = convert(raw,"csv","xlsx")
        rows = json.loads(convert(book,"xlsx","json"))
        self.assertEqual(rows[0]["ID"],"001")
        self.assertEqual(rows[1]["Name"],"=2+3")
        self.assertIn(b"'=2+3",convert(book,"xlsx","csv"))
        for invalid in (b"A,A\n1,2",b"A,B\n1",b"A,B"):
            with self.assertRaises(ValueError):
                convert(invalid,"csv","json")

    def test_table_in_pdf(self):
        pdf = convert(b"City,Value\nDelhi,80\nPune,75", "csv","pdf")
        xlsx = convert(pdf,"pdf","xlsx")
        self.assertIn(b"Delhi",convert(xlsx,"xlsx","csv"))

    def test_renderer_retries_once(self):
        import subprocess
        from docpack import office_render
        deck = convert(b"# Example", "md", "pptx")
        timeout = subprocess.TimeoutExpired("node", 30)
        expected = pages("Example")
        ok = subprocess.CompletedProcess([],0,stdout=expected)
        with patch.object(office_render,"runtime",return_value="node"):
            with patch.object(subprocess,"run",side_effect=[timeout,ok]) as run:
                self.assertEqual(office_render.render(deck,"pptx"),expected)
                self.assertEqual(run.call_count,2)
            with patch.object(subprocess,"run",side_effect=timeout) as run:
                with self.assertRaisesRegex(ValueError,"twice"):
                    office_render.render(deck,"pptx")
                self.assertEqual(run.call_count,2)

    def test_bad_plan(self):
        for steps in ([], ["pdf"]*5, ["nonexistent"], ["xlsx", "pptx"]):
            with self.assertRaises(ValueError):
                validate(dict(source="pdf",steps=steps))
        with self.assertRaises(ValueError):
            validate(dict(source="md",steps=["docx"],password="secret"))

    def test_saved_workflow(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ,DOCPACK_DATA_DIR=tmp):
            plan = dict(source="md",steps=["docx","md","pdf"],numbers=True)
            presets("save","Letters",plan)
            with self.assertRaises(ValueError):
                presets("save","Letters",plan)
            data = process(b"# Heading",presets()["Letters"])
            self.assertIn(b"Heading",convert(data,"pdf","txt"))
            self.assertEqual(presets("remove","Letters"),{})

    def test_batch(self):
        class Inline:
            def run(self, fn,*args):
                return fn(*args)
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            child = root/"child"
            child.mkdir()
            (root/"one.csv").write_text("A,B\n1,2")
            (child/"one.csv").write_text("A,B\n2,3")
            (child/"bad.csv").write_text("A,A\n1,2")
            out = root/"out"
            save_result(out,"one.json",b"keep")
            self.assertEqual(batch(Inline(),root,out,dict(source="csv",steps=["json"]),True),1)
            self.assertEqual((out/"one.json").read_bytes(),b"keep")
            self.assertTrue((out/"child/one.json").exists())
            self.assertEqual(len(list(out.glob("*.json"))),2)


class PDFTools(TestCase):
    def test_compare(self):
        a = pages("A","B")
        self.assertEqual(json.loads(compare(a,a))["differences"],0)
        changes = json.loads(compare(a,pages("A","New","B")))["changes"]
        self.assertEqual(changes,[{"change":"added","after":2}])
        self.assertTrue(json.loads(compare(a,pages("A","C")))["changes"][0]["text_changed"])

    def test_locked(self):
        buf = io.BytesIO()
        with pikepdf.open(io.BytesIO(pages("Private"))) as pdf:
            pdf.save(buf,encryption=pikepdf.Encryption(owner="owner",user="reader"))
        self.assertTrue(json.loads(inspect_document(buf.getvalue()))["locked"])
        with self.assertRaises(ValueError):
            stamp(buf.getvalue(),"Draft")

    def test_signed(self):
        out = io.BytesIO()
        with pikepdf.open(io.BytesIO(pages("Signed"))) as pdf:
            pdf.Root.Perms = pikepdf.Dictionary(DocMDP=pikepdf.Dictionary(Type=pikepdf.Name.Sig))
            pdf.save(out)
        self.assertTrue(json.loads(inspect_document(out.getvalue()))["signed"])
        with self.assertRaises(ValueError):
            stamp(out.getvalue(),"Draft")

    def test_crop_and_rotation(self):
        out = io.BytesIO()
        with pikepdf.open(io.BytesIO(pages("A","B","C","D"))) as pdf:
            for i,p in enumerate(pdf.pages):
                p.Rotate = i*90
                p.CropBox = [10,15,320,425]
            pdf.save(out)
        result = stamp(out.getvalue(),"DRAFT", True, 24)
        with pdfium.PdfDocument(result) as doc:
            for i in range(4):
                page = doc[i]
                text = page.get_textpage().get_text_bounded()
                self.assertIn(str(i+24),text)
                image = page.render(scale=2).to_pil().convert("L")
                w,h = image.size
                self.assertLess(image.crop((w//2-24,h-60,w//2+24,h)).getextrema()[0],160)
