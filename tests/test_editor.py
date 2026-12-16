import io
import unittest

import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageDraw

from docpack.convert import convert
from docpack.editor import edit_pdf


class EditorTests(unittest.TestCase):
    def setUp(self):
        self.pdf = convert(b"# Example\n---\n# Next", "md", "pdf")
        image = Image.new("RGBA", (200, 200))
        ImageDraw.Draw(image).rectangle((0, 0, 50, 50), fill="red")
        out = io.BytesIO()
        image.save(out, "PNG")
        self.png = out.getvalue()

    def test_orientation(self):
        for angle in (0, 90, 180, 270):
            with self.subTest(angle=angle), pikepdf.open(io.BytesIO(self.pdf)) as doc:
                doc.pages[0].obj.Rotate = angle
                buf = io.BytesIO()
                doc.save(buf)
                data = buf.getvalue()
                result = edit_pdf(data+self.png, dict(bytes=len(data), layers=[[0, len(self.png)]]))
                with pdfium.PdfDocument(result) as pdf:
                    self.assertEqual(len(pdf), 2)
                    page = pdf[0]
                    image = page.render().to_pil()
                    self.assertEqual(image.getpixel((15, 15))[:3], (255, 0, 0))
                    self.assertIn("Example", page.get_textpage().get_text_bounded())

    def test_navigation(self):
        result = edit_pdf(self.pdf, dict(bytes=len(self.pdf), bookmarks=[[1, "Second"]], footer="{page} / {pages}"))
        with pdfium.PdfDocument(result) as pdf:
            self.assertIn("2 / 2", pdf[1].get_textpage().get_text_bounded())
        with pikepdf.open(io.BytesIO(result)) as pdf, pdf.open_outline() as outline:
            self.assertEqual(outline.root[-1].title, "Second")

    def test_invalid_pages(self):
        for index in (-1, 2):
            with self.assertRaises(ValueError):
                edit_pdf(self.pdf+self.png, dict(bytes=len(self.pdf), layers=[[index, len(self.png)]]))
