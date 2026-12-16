import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pikepdf
import pypdfium2
from reportlab.pdfgen.canvas import Canvas

from docpack.library import library
from docpack.revise import revise
from docpack.windows_setup import entries, install


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        buf = io.BytesIO()
        c = Canvas(buf, pagesize=(600, 800))
        c.drawString(55, 550, "First page")
        form = c.acroForm
        form.textfield(name="Full name", x=50, y=450)
        form.checkbox(name="Agree", x=50, y=350)
        form.choice(name="City", x=50, y=290, options=["Delhi", "Pune"], value="Delhi")
        for i, title in enumerate(["yes", "no"]):
            form.radio(name="Choice", value=title, x=50+i*60, y=200, selected=i==0)
        c.showPage()
        c.drawString(55, 550, "First page")
        c.showPage()
        c.save()
        self.data = buf.getvalue()

    def test_forms(self):
        values = {"Full name":"Aaditya", "Agree":True, "City":"Pune", "Choice":"/no"}
        result = revise(self.data, dict(mode="fill", values=values))
        fields = json.loads(revise(result, dict(mode="fields")))
        self.assertEqual(values, {f["key"]:f["value"] for f in fields})
        with self.assertRaises(ValueError):
            revise(self.data, dict(mode="fill", values={"City":"Invalid"}))

    def test_replace(self):
        for index in (None, 0):
            result = revise(self.data, dict(mode="replace", page=index, old="First", new="One"))
            with pypdfium2.PdfDocument(result) as doc:
                self.assertIn("One page", doc[0].get_textpage().get_text_bounded())
                self.assertIn("First page" if index == 0 else "One page", doc[1].get_textpage().get_text_bounded())
        for old, new in (("Unknown","abc"), ("First","A much longer string"), ("","test")):
            with self.assertRaises(ValueError):
                revise(self.data, dict(mode="replace", old=old, new=new))

    def test_crop(self):
        for angle, expected in [(0,[60,0,600,800]), (90,[0,80,600,800]), (180,[0,0,540,800]), (270,[0,0,600,720])]:
            with pikepdf.open(io.BytesIO(self.data)) as doc:
                doc.pages[0].obj.Rotate = angle
                buf = io.BytesIO()
                doc.save(buf)
            result = revise(buf.getvalue(), dict(mode="crop", page=0, margins=[10,0,0,0]))
            with pypdfium2.PdfDocument(buf.getvalue()) as original, pypdfium2.PdfDocument(result) as cropped:
                before = original[0].render().to_pil().copy()
                after = cropped[0].render().to_pil().copy()
                self.assertEqual(before.crop((before.width//10, 0, before.width, before.height)).tobytes(),
                                 after.tobytes())
            with pikepdf.open(io.BytesIO(result)) as doc:
                self.assertEqual(list(doc.pages[0].cropbox), expected)
                self.assertEqual(list(doc.pages[1].cropbox), [0,0,600,800])

    def test_rebuild(self):
        data = revise(self.data, dict(mode="repair"))
        with pikepdf.open(io.BytesIO(data), attempt_recovery=False) as doc:
            self.assertFalse(doc.check_pdf_syntax())

    def test_storage(self):
        with tempfile.TemporaryDirectory() as tmp, patch("docpack.library.data_dir",return_value=Path(tmp)):
            item = dict(kind="session",title="../outside",id="a"*32)
            library("store", item, b"old")
            library("store", item, b"new")
            self.assertEqual(library("load",item,b""), b"new")
            self.assertEqual(library("remove",item,b""), b"[]")
            with self.assertRaises(ValueError):
                library("load",dict(id="../other"),b"")

    def test_interrupted_drop(self):
        from docpack.session import Session, ExportError
        from unittest.mock import Mock
        with tempfile.TemporaryDirectory() as tmp, patch("docpack.session.data_dir", return_value=Path(tmp)):
            session = Session(Mock())
            with self.assertRaises(ExportError):
                session.upload("scan.pdf", io.BytesIO(b"part"), 100)
            self.assertFalse(list(session.scratch.iterdir()))

    def test_partial_library_item(self):
        with tempfile.TemporaryDirectory() as tmp, patch("docpack.library.data_dir",return_value=Path(tmp)):
            entry = dict(kind="session",title="Keep",id="a"*32)
            library("store",entry,b"saved")
            folder = Path(tmp)/"editor"
            (folder/("b"*32+".bin")).write_bytes(b"{}")
            self.assertEqual(json.loads(library("list",{},b""))[0]["title"],"Keep")
            path = folder/(entry["id"]+".bin")
            path.write_bytes(path.read_bytes()[:-1])
            with self.assertRaises(ValueError):
                library("load",entry,b"")

    def test_separate_viewers(self):
        from docpack.session import Session
        from unittest.mock import Mock
        with tempfile.TemporaryDirectory() as tmp, patch("docpack.session.data_dir", return_value=Path(tmp)):
            first = Session(Mock())
            first.scratch.mkdir()
            original = first.scratch/"dropped.pdf"
            original.write_bytes(self.data)
            other = Session(Mock(), isolated=True)
            other.wipe_scratch()
            self.assertEqual(original.read_bytes(), self.data)

    def test_install_to_empty_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/"portable"
            target = Path(tmp)/"program files"/"DocPack"
            (source/"runtime").mkdir(parents=True)
            (source/"runtime"/"python.exe").write_bytes(b"fixture")
            (source/"personal.pdf").write_bytes(b"private")
            install(source,target)
            self.assertFalse((target/"personal.pdf").exists())
            with self.assertRaises(ValueError):
                install(source,target)
            commands = [v for k,n,v in entries(target) if k.endswith("command")]
            self.assertEqual(len(commands),2)
            self.assertTrue(all(c.startswith('"') and c.endswith(' --open "%1"') for c in commands))
