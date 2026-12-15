from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageFont

from docpack.finish import finish


class SearchableScan(TestCase):
    def test_english_and_skip(self):
        with TemporaryDirectory() as folder:
            src, out, copy = [str(Path(folder, x + ".pdf")) for x in ("scan", "out", "copy")]
            image = Image.new("RGB", (1400, 400), "white")
            ImageDraw.Draw(image).text((80, 100), "Invoice Number 12345", font=ImageFont.load_default(90), fill="black")
            image.save(src, resolution=180)
            self.assertEqual(finish(src, out, {"ocr": True})["stats"]["recognized"], 1)
            with pdfium.PdfDocument(src) as a, pdfium.PdfDocument(out) as b:
                self.assertIn("12345", b[0].get_textpage().get_text_bounded())
                self.assertEqual(a[0].render().to_pil().tobytes(), b[0].render().to_pil().tobytes())
            self.assertEqual(finish(out, copy, {"ocr": True})["stats"]["skipped"], 1)

    def test_hindi_layer_on_rotated_page(self):
        with TemporaryDirectory() as folder:
            src, out = [str(Path(folder, x + ".pdf")) for x in ("scan", "out")]
            with pikepdf.new() as pdf:
                pdf.add_blank_page().Rotate = 90
                pdf.save(src)
            with patch("docpack.ocr.words", return_value=[(80, 90, 220, 50, "भारत")]):
                finish(src, out, {"ocr": True, "password": "example-password"})
            with pdfium.PdfDocument(out, password="example-password") as doc:
                self.assertIn("भारत", doc[0].get_textpage().get_text_bounded())
