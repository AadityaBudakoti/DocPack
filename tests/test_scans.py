import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image, ImageDraw

from docpack import scans, submissions, page_tools
from docpack.convert import convert


class ScanTests(unittest.TestCase):
    def setUp(self):
        self.im = Image.new("RGB", (600, 400), "white")
        for y in range(50, 350, 24):
            ImageDraw.Draw(self.im).rectangle((50, y, 540, y+4), fill="black")
        out = io.BytesIO()
        self.im.save(out, "PNG")
        self.raw = out.getvalue()
        self.rules = dict(format="png", kind="signature")

    def test_signature(self):
        data = scans.handle("prepare", self.raw, dict(rules=dict(self.rules, width=300), transparent=True))
        with Image.open(io.BytesIO(data)) as im:
            self.assertEqual(im.size, (300, 200))
            self.assertEqual(im.getchannel("A").getextrema(), (0, 255))

    def test_deskew(self):
        rotated = self.im.rotate(3, fillcolor="white")
        self.assertAlmostEqual(scans.deskew_angle(rotated), -3, delta=.5)
        self.assertEqual(scans.deskew_angle(Image.new("RGB", (100, 100), "white")), 0)

    def test_limits(self):
        for extra in (dict(minKB=500), dict(minKB=5, maxKB=2), dict(width=8000, height=8000)):
            with self.assertRaises(ValueError):
                scans.handle("prepare", self.raw, dict(rules=dict(self.rules, **extra)))
        with self.assertRaises(ValueError):
            scans.handle("prepare", self.raw, dict(rules=self.rules, crop=[1, 0, 0, 1]))

    def test_jpeg(self):
        data = scans.handle("prepare", self.raw, dict(rules=dict(self.rules, format="jpg", maxKB=24)))
        self.assertLessEqual(len(data), 24000)
        self.assertEqual(Image.open(io.BytesIO(data)).format, "JPEG")

    def test_pdf(self):
        pdf = convert(b"# First page\n---\n# Second page", "md", "pdf")
        opts = dict(rules=dict(kind="document", format="pdf"))
        with self.assertRaisesRegex(ValueError, "flatten"):
            scans.handle("prepare", pdf, opts)
        result = scans.handle("prepare", pdf, dict(opts, flatten=True))
        opts["rules"]["maxPages"] = 1
        info = json.loads(scans.handle("readiness", result, opts))
        self.assertEqual(info["pages"], 2)
        self.assertTrue(info["issues"])
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder)/"source.pdf"
            p.write_bytes(pdf)
            sources = {"a": dict(kind="pdf", path=str(p), password=None)}
            pages = [dict(src="a", index=i, rotate=0) for i in (1, 0, 1)]
            self.assertEqual(page_tools.find(pages, sources, "SECOND"), [0, 2])
            self.assertIn(dict(first=0, second=2, kind="same"), page_tools.find(pages, sources))

    def test_catalog(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(submissions, "data_dir", return_value=Path(folder)):
            entry = dict(action="save", name="Exam", rules=self.rules)
            submissions.catalog(entry)
            self.assertIn("Exam", submissions.catalog({})["saved"])
            with self.assertRaises(ValueError):
                submissions.catalog(entry)
            self.assertFalse(submissions.catalog(dict(action="remove", name="Exam"))["saved"])

    def test_preset_dates(self):
        from datetime import date
        for name, rules in submissions.PRESETS.items():
            date.fromisoformat(rules["checked"]), date.fromisoformat(rules["until"])
            self.assertTrue(rules["url"].startswith("https://"), name)
            self.assertNotIn("?", rules["url"], name + " links to a session URL")
        gate = "GATE 2027 · Photograph"
        self.assertFalse(submissions.current(date(2027, 3, 31))[gate]["expired"])
        self.assertTrue(submissions.current(date(2027, 4, 1))[gate]["expired"])
        self.assertNotIn("expired", submissions.PRESETS[gate])

    def test_ratio(self):
        rules = submissions.PRESETS["GATE 2027 · Photograph"]
        info = dict(format="jpg", width=400, height=520, bytes=5000)
        self.assertFalse(submissions.issues(info, rules))
        self.assertTrue(submissions.issues(dict(info, height=300), rules))
