"""Phase 2: lossless optimizer, hidden-info removal, locking, clean-up mode."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import pikepdf
import pypdfium2 as pdfium
from pikepdf import Name

from tests import corpus
from tests.test_engine import _tmp_root


def render_all(path: Path, password: str | None = None) -> list[bytes]:
    doc = pdfium.PdfDocument(str(path), password=password)
    try:
        return [doc[i].render(scale=1).to_pil().convert("RGB").tobytes() for i in range(len(doc))]
    finally:
        doc.close()


def first_image(pdf: pikepdf.Pdf, page: int = 0, name: str = "/Im0"):
    return pdf.pages[page].Resources.XObject[name]


class _Dir(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp(prefix="dp2-", dir=_tmp_root()))


class OptimizeTests(_Dir):
    def _optimize(self, src: Path) -> tuple[Path, dict]:
        from docpack.optimize import reencode_images

        out = self.dir / ("opt_" + src.name)
        with pikepdf.open(src) as pdf:
            stats = reencode_images(pdf)
            pdf.save(out)
        return out, stats

    def test_gray_rgb_becomes_gray(self):
        src = corpus.gray_rgb_scan(self.dir / "scan.pdf")
        out, stats = self._optimize(src)
        with pikepdf.open(out) as pdf:
            self.assertEqual(first_image(pdf).ColorSpace, Name.DeviceGray)
        self.assertEqual(stats["gray"], 2)
        self.assertEqual(render_all(src), render_all(out))
        self.assertLess(out.stat().st_size, src.stat().st_size)

    def test_bilevel_becomes_1bit(self):
        src = corpus.bilevel_rgb_scan(self.dir / "bw.pdf")
        out, stats = self._optimize(src)
        with pikepdf.open(out) as pdf:
            self.assertEqual(int(first_image(pdf).BitsPerComponent), 1)
        self.assertEqual(stats["bilevel"], 1)
        self.assertEqual(render_all(src), render_all(out))

    def test_jpeg_untouched(self):
        src = corpus.jpeg_only(self.dir / "j.pdf", self.dir / "j.jpg")
        with pikepdf.open(src) as pdf:
            before = first_image(pdf).read_raw_bytes()
        out, stats = self._optimize(src)
        with pikepdf.open(out) as pdf:
            self.assertEqual(first_image(pdf).read_raw_bytes(), before)
        self.assertEqual(stats["reencoded"], 0)

    def test_icc_keeps_colorspace(self):
        src = corpus.gray_rgb_scan(self.dir / "icc.pdf", pages=1, icc=True)
        out, _ = self._optimize(src)
        with pikepdf.open(out) as pdf:
            self.assertEqual(first_image(pdf).ColorSpace[0], Name.ICCBased)
        self.assertEqual(render_all(src), render_all(out))

    def test_smask_not_colour_reduced(self):
        src = corpus.gray_rgb_with_smask(self.dir / "mask.pdf")
        with pikepdf.open(src) as pdf:
            mask_before = first_image(pdf).SMask.read_bytes()
        out, _ = self._optimize(src)
        with pikepdf.open(out) as pdf:
            sm = first_image(pdf).SMask
            self.assertEqual(sm.ColorSpace, Name.DeviceGray)
            self.assertEqual(int(sm.BitsPerComponent), 8)
            self.assertEqual(sm.read_bytes(), mask_before)
        self.assertEqual(render_all(src), render_all(out))

    def test_dedupe_merged_logo(self):
        from docpack.optimize import dedupe_streams

        merged = pikepdf.new()
        for p in corpus.repeated_logo(self.dir):
            with pikepdf.open(p) as one:
                merged.pages.extend(one.pages)
        n = dedupe_streams(merged)
        out = self.dir / "merged.pdf"
        merged.save(out)
        self.assertEqual(n, 2)
        with pikepdf.open(out) as pdf:
            images = [o for o in pdf.objects if isinstance(o, pikepdf.Stream) and o.get("/Subtype") == Name.Image]
            self.assertEqual(len(images), 1)

    def test_digest_normalizes_gray(self):
        from PIL import Image

        from docpack.images import _pixels_digest

        g = Image.linear_gradient("L").resize((64, 64))
        self.assertEqual(_pixels_digest(g.convert("RGB")), _pixels_digest(g))


if __name__ == "__main__":
    unittest.main()
