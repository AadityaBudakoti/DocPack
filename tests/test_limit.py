import os
import tempfile
import time
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from PIL import Image, ImageDraw, ImageFont

from docpack.session import Session


class LimitTests(TestCase):
    def test_preview_and_cancel(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, DOCPACK_DATA_DIR=folder):
            path = Path(folder, "scan.pdf")
            im = Image.new("RGB", (1600, 600), "white")
            ImageDraw.Draw(im).text((50, 100), "Invoice Number 12345", font=ImageFont.load_default(100), fill="black")
            im.save(path, resolution=180)
            session = Session()
            try:
                sid = session.add([str(path)])["added"][0]["id"]
                for action in ("cancel", "approve", "impossible"):
                    dest = Path(folder, action + ".pdf")
                    limit = 1 if action == "impossible" else 12
                    session.start_export(dict(mode="clean", pages=[dict(src=sid, index=0)],
                        output=dict(dir=folder, name=dest.name), options=dict(target_kb=limit, review="preview")))
                    job = session.job
                    deadline = time.monotonic() + 90
                    responded = False
                    while job.status == "running":
                        self.assertLess(time.monotonic(), deadline)
                        preview = job.preview
                        if preview and not responded:
                            responded = True
                            self.assertFalse(dest.exists())
                            self.assertLessEqual(preview["bytes"], limit * 1000)
                            self.assertGreater(preview["before"], preview["bytes"])
                            self.assertTrue(preview["original"].startswith("iVBOR"))
                            self.assertTrue(preview["image"].startswith("iVBOR"))
                            if action == "approve":
                                job.approved.set()
                            else:
                                session.cancel()
                        time.sleep(.04)
                    self.assertEqual(responded, action != "impossible")
                    expected = {"cancel": "cancelled", "approve": "done", "impossible": "failed"}
                    self.assertEqual(job.status, expected[action], job.results)
                    self.assertEqual(dest.exists(), action == "approve")
                    if dest.exists():
                        self.assertLessEqual(dest.stat().st_size, limit*1000)
            finally:
                session.pool.shutdown()
