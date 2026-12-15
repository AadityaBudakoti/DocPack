import tempfile
from pathlib import Path
from unittest import TestCase

import pikepdf
import pypdfium2 as pdfium

from docpack import visual


class VisualExport(TestCase):
    def test_redaction(self):
        with tempfile.TemporaryDirectory() as folder:
            src, dst = [str(Path(folder, name)) for name in ("a.pdf", "b.pdf")]
            with pikepdf.new() as pdf:
                page = pdf.add_blank_page(page_size=(144, 144))
                page.Contents = pdf.make_stream(b"0 0 1 rg 0 0 144 144 re f % PRIVATE")
                pdf.docinfo["/Title"] = "PRIVATE"
                pdf.attachments["text.txt"] = b"PRIVATE"
                pdf.save(src)
            checks = visual.build(src, dst, {"0": [[.25, .25, .75, .75]]})
            self.assertEqual(visual.verify(dst, None, checks, False), [])
            self.assertTrue(visual.verify(dst, None, ["wrong"], False))
            with pdfium.PdfDocument(dst) as doc:
                im = doc[0].render().to_pil().convert("RGB")
                self.assertEqual(im.getpixel((72, 72)), (0, 0, 0))
                self.assertEqual(im.getpixel((12, 12)), (0, 0, 255))
            with pikepdf.open(dst) as pdf:
                self.assertFalse(pdf.attachments)
                self.assertFalse(pdf.docinfo.get("/Title"))
                self.assertNotIn(b"PRIVATE", pdf.pages[0].Contents.read_bytes())

    def test_invalid_marks(self):
        for marks in ({"0": [[0,0,2,1]]}, {"1": [[0,0,1,1]]}, {"0": []}):
            with self.assertRaises(ValueError):
                visual.validate(marks, 1)
