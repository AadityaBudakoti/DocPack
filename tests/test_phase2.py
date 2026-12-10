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


class ScrubTests(_Dir):
    ALL = dict(info=True, attachments=True, scripts=True)

    def _all_objects(self, pdf):
        yield pdf.Root
        yield from pdf.objects

    def test_info_keeps_title_only(self):
        from docpack.scrub import scrub

        with pikepdf.open(corpus.metadata_heavy(self.dir / "m.pdf")) as pdf:
            scrub(pdf, info=True, attachments=False, scripts=False)
            self.assertEqual(set(pdf.docinfo.keys()), {"/Title"})
            self.assertNotIn("/Metadata", pdf.Root)
            for o in self._all_objects(pdf):
                if isinstance(o, (pikepdf.Dictionary, pikepdf.Stream)):
                    for k in ("/Metadata", "/PieceInfo", "/Thumb"):
                        self.assertNotIn(k, o)

    def test_annotation_author_removed_field_name_kept(self):
        from docpack.assemble import count_widgets
        from docpack.scrub import scrub

        with pikepdf.open(corpus.metadata_heavy(self.dir / "m.pdf")) as pdf:
            before = count_widgets(pdf)
            scrub(pdf, info=True, attachments=False, scripts=False)
            annots = list(pdf.pages[0].Annots)
            text = [a for a in annots if a.Subtype == Name.Text][0]
            self.assertNotIn("/T", text)
            self.assertNotIn("/M", text)
            names = {str(f.T) for f in pdf.Root.AcroForm.Fields}
            self.assertIn("name", names)
            self.assertEqual(count_widgets(pdf), before)

    def test_attachments_only_when_asked(self):
        from docpack.scrub import scrub

        with pikepdf.open(corpus.metadata_heavy(self.dir / "m.pdf")) as pdf:
            scrub(pdf, info=True, attachments=False, scripts=False)
            self.assertEqual(len(pdf.attachments), 1)
            notes = scrub(pdf, info=False, attachments=True, scripts=False)
            self.assertEqual(len(pdf.attachments), 0)
            self.assertIn("Removed 1 attachment.", notes)

    def test_scripts_removed(self):
        from docpack.scrub import scrub

        with pikepdf.open(corpus.metadata_heavy(self.dir / "m.pdf")) as pdf:
            notes = scrub(pdf, info=False, attachments=False, scripts=True)
            self.assertNotIn("/JavaScript", pdf.Root.Names)
            self.assertNotIn("/OpenAction", pdf.Root)
            self.assertNotIn("/AA", pdf.pages[0].obj)
            self.assertTrue(any("form totals" in n for n in notes))
        with pikepdf.open(corpus.metadata_heavy(self.dir / "g.pdf", open_action="goto")) as pdf:
            scrub(pdf, info=False, attachments=False, scripts=True)
            self.assertIn("/OpenAction", pdf.Root)

    def test_leftovers_detects(self):
        from docpack.scrub import leftovers, scrub

        with pikepdf.open(corpus.metadata_heavy(self.dir / "m.pdf")) as pdf:
            found = leftovers(pdf, **self.ALL)
            for word in ("hidden info", "attachment", "script"):
                self.assertTrue(any(word in p for p in found), (word, found))
            scrub(pdf, **self.ALL)
            self.assertEqual(leftovers(pdf, **self.ALL), [])


FULL = {"compress": True, "reencode": True, "info": True, "attachments": False, "scripts": True, "password": None}


class FinishTests(_Dir):
    def _build(self, src: Path, password: str | None = None):
        from docpack.assemble import build

        with pikepdf.open(src, password=password or "") as pdf:
            n = len(pdf.pages)
        sources = {"s": {"path": str(src), "kind": "pdf", "name": src.name, "password": password, "flags": []}}
        spec = {"pages": [{"src": "s", "index": i, "rotate": 0} for i in range(n)], "sources": sources, "options": {}}
        raw = self.dir / ("raw_" + src.name)
        return raw, build(spec, str(raw)), sources

    def _finish(self, src: Path, **opts):
        from docpack.finish import finish

        raw, plan, sources = self._build(src)
        out = self.dir / ("out_" + src.name)
        plan["finish"] = finish(str(raw), str(out), {**FULL, **opts})
        return raw, out, plan, sources

    def _checks(self, out: Path, plan, sources, password=None):
        from docpack.guard import check_pages, structure_check

        return structure_check(str(out), plan, password) + check_pages(str(out), plan, sources, 0, len(plan["pages"]), password)

    def test_finish_compress_check_passes(self):
        raw, out, plan, sources = self._finish(corpus.gray_rgb_scan(self.dir / "scan.pdf"))
        self.assertLess(out.stat().st_size, raw.stat().st_size)
        self.assertEqual(plan["finish"]["bytes"], out.stat().st_size)
        self.assertEqual(self._checks(out, plan, sources), [])

    def test_lock_aes256(self):
        _, out, plan, sources = self._finish(corpus.gray_rgb_scan(self.dir / "scan.pdf"), password="test-pw")
        with self.assertRaises(pikepdf.PasswordError):
            pikepdf.open(out)
        with pikepdf.open(out, password="test-pw") as pdf:
            self.assertEqual(pdf.encryption.R, 6)
        self.assertTrue(plan["finish"]["encrypted"])
        self.assertEqual(self._checks(out, plan, sources, "test-pw"), [])

    def test_lock_unicode_password(self):
        pw = "पासवर्ड🔒"
        _, out, plan, sources = self._finish(corpus.plain(self.dir / "p.pdf", 2, "Doc"), password=pw)
        with pikepdf.open(out, password=pw):
            pass
        pdfium.PdfDocument(str(out), password=pw).close()
        self.assertEqual(self._checks(out, plan, sources, pw), [])

    def test_guard_catches_leftover(self):
        _, out, plan, sources = self._finish(corpus.metadata_heavy(self.dir / "m.pdf"), info=False)
        plan["finish"]["scrub"]["info"] = True
        problems = self._checks(out, plan, sources)
        self.assertTrue(any("hidden info" in p for p in problems), problems)

    def test_guard_wrong_lock(self):
        _, out, plan, sources = self._finish(corpus.plain(self.dir / "p.pdf", 1, "Doc"))
        plan["finish"]["encrypted"] = True
        self.assertTrue(any("password" in p for p in self._checks(out, plan, sources)))

    def test_fresh_id_and_no_producer(self):
        src = corpus.metadata_heavy(self.dir / "m.pdf")
        _, out, _, _ = self._finish(src)
        with pikepdf.open(src) as a, pikepdf.open(out) as b:
            self.assertNotEqual(bytes(a.trailer.ID[0]), bytes(b.trailer.ID[0]))
            self.assertNotIn("/Producer", b.docinfo)


class SessionPhase2Tests(_Dir):
    @classmethod
    def setUpClass(cls) -> None:
        import os
        from unittest import mock

        from docpack.workers import WorkerPool

        cls.pool = WorkerPool(2)
        cls.env = mock.patch.dict(os.environ, {"DOCPACK_DATA_DIR": str(_tmp_root() / "data")})
        cls.env.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.pool.shutdown()
        cls.env.stop()

    def session(self, pool=None):
        from docpack.session import Session

        return Session(pool or self.pool)

    def wait(self, s) -> dict:
        import time

        for _ in range(600):
            if s.job and s.job.status != "running":
                return s.job.public()
            time.sleep(0.05)
        self.fail("export never finished")

    def all_pages(self, s, sid):
        return [{"src": sid, "index": i} for i in range(len(s.sources[sid].info["pages"]))]

    def no_temps(self):
        import os

        self.assertEqual([n for n in os.listdir(self.dir) if n.startswith(".dp-")], [])

    def test_clean_mode_name_and_guards(self):
        from docpack.session import ExportError

        s = self.session()
        sid = s.add([str(corpus.gray_rgb_scan(self.dir / "scan.pdf"))])["added"][0]["id"]
        s.start_export({"mode": "clean", "pages": self.all_pages(s, sid)})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        r = job["results"][0]
        self.assertEqual(r["name"], "scan_clean.pdf")
        self.assertLess(r["bytes"], r["bytes_before"])
        pages = self.all_pages(s, sid)
        pages[0]["rotate"] = 90
        with self.assertRaises(ExportError) as cm:
            s.start_export({"mode": "clean", "pages": pages})
        self.assertEqual(str(cm.exception), "Clean up works on one PDF with its pages unchanged. Use Merge to save your changes.")
        off = {"compress": False, "scrub": {"info": False, "attachments": False, "scripts": False}, "lock": None}
        with self.assertRaises(ExportError) as cm:
            s.start_export({"mode": "clean", "pages": self.all_pages(s, sid), "options": off})
        self.assertEqual(str(cm.exception), "Turn on at least one option to clean up.")

    def _locked(self, name: str, pw: str):
        base = corpus.plain(self.dir / f"base_{name}", 2, name)
        return corpus.encrypted(self.dir / name, base, user=pw, owner=pw + "-own")

    def test_relock_same_password(self):
        s = self.session()
        sid = s.add([str(self._locked("l.pdf", "Zq9-secret"))])["added"][0]["id"]
        s.unlock(sid, "Zq9-secret")
        s.start_export({"mode": "merge", "pages": self.all_pages(s, sid), "options": {"lock": {"same": True}}})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        self.assertTrue(job["results"][0]["locked"])
        out = job["results"][0]["path"]
        with self.assertRaises(pikepdf.PasswordError):
            pikepdf.open(out)
        pikepdf.open(out, password="Zq9-secret").close()
        self.assertFalse(any("isn't password-protected" in n for n in job["results"][0]["notes"]))
        import json

        self.assertNotIn("Zq9-secret", json.dumps(s.state()))
        self.assertNotIn("Zq9-secret", json.dumps(job))

    def test_relock_different_passwords_refused(self):
        from docpack.session import ExportError

        s = self.session()
        a = s.add([str(self._locked("a.pdf", "one"))])["added"][0]["id"]
        b = s.add([str(self._locked("b.pdf", "two"))])["added"][0]["id"]
        s.unlock(a, "one")
        s.unlock(b, "two")
        with self.assertRaises(ExportError) as cm:
            s.start_export({"mode": "merge", "pages": self.all_pages(s, a) + self.all_pages(s, b), "options": {"lock": {"same": True}}})
        self.assertEqual(str(cm.exception), "The locked files use different passwords. Type the password to use.")
        self.no_temps()

    def test_pw_group(self):
        s = self.session()
        a = s.add([str(self._locked("a.pdf", "same"))])["added"][0]["id"]
        b = s.add([str(self._locked("b.pdf", "same"))])["added"][0]["id"]
        c = s.add([str(self._locked("c.pdf", "other"))])["added"][0]["id"]
        groups = [s.unlock(x, pw)["pw_group"] for x, pw in ((a, "same"), (b, "same"), (c, "other"))]
        self.assertEqual(groups[0], groups[1])
        self.assertNotEqual(groups[0], groups[2])
        self.assertIsNotNone(groups[0])
        plain = s.add([str(corpus.plain(self.dir / "p.pdf", 1, "P"))])["added"][0]
        self.assertIsNone(plain["pw_group"])

    def test_owner_password_is_not_an_open_password(self):
        """A file that opens freely but needs its owner password to rearrange pages must not
        pre-tick re-lock: the original never asked anyone for a password."""
        s = self.session()
        base = corpus.plain(self.dir / "base_r.pdf", 2, "R")
        r = corpus.encrypted(self.dir / "r.pdf", base, user="", owner="own", allow_assembly=False)
        sid = s.add([str(r)])["added"][0]["id"]
        self.assertIsNone(s.unlock(sid, "own")["pw_group"])

    def test_jpeg_only_already_compact(self):
        s = self.session()
        sid = s.add([str(corpus.jpeg_only(self.dir / "j.pdf", self.dir / "j.jpg"))])["added"][0]["id"]
        s.start_export({"mode": "clean", "pages": self.all_pages(s, sid)})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        r = job["results"][0]
        self.assertLessEqual(r["bytes"], r["bytes_before"])
        self.assertTrue(any("Already compact" in n for n in r["notes"]), r["notes"])

    def test_reencode_fallback(self):
        from unittest import mock

        from docpack import guard
        from tests.test_engine import _InlinePool

        real = guard.check_pages
        calls = {"n": 0}

        def flaky(*a, **k):
            calls["n"] += 1
            return ["Page 1 doesn't match."] if calls["n"] == 1 else real(*a, **k)

        s = self.session(_InlinePool())
        sid = s.add([str(corpus.gray_rgb_scan(self.dir / "scan.pdf", pages=1))])["added"][0]["id"]
        with mock.patch.object(guard, "check_pages", flaky):
            s.start_export({"mode": "clean", "pages": self.all_pages(s, sid)})
            job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        self.assertTrue(any("re-packed safely" in n for n in job["results"][0]["notes"]))
        self.no_temps()

    def test_pdfa_note(self):
        s = self.session()
        sid = s.add([str(corpus.pdfa(self.dir / "arch.pdf"))])["added"][0]["id"]
        s.start_export({"mode": "clean", "pages": self.all_pages(s, sid)})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        self.assertIn("arch.pdf was PDF/A; removing hidden info means the copy is no longer PDF/A.", job["results"][0]["notes"])


    def test_phase1_options_survive(self):
        """Phase 1's own export options must still reach the page builder."""
        s = self.session()
        img = s.add([str(corpus.jpeg(self.dir / "photo.jpg"))])["added"][0]["id"]
        a = s.add([str(corpus.plain(self.dir / "a.pdf", 1, "A"))])["added"][0]["id"]
        s.start_export({"mode": "merge", "pages": [{"src": img, "index": 0}, {"src": a, "index": 0}],
                        "options": {"image_page": "letter", "bookmarks": False}})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        with pikepdf.open(job["results"][0]["path"]) as pdf:
            box = [round(float(v)) for v in pdf.pages[0].mediabox]
            self.assertEqual(sorted(box[2:]), [612, 792])  # Letter (landscape photo → landscape page)
            self.assertNotIn("/Outlines", pdf.Root)


class CliTests(_Dir):
    def setUp(self):
        import os
        from unittest import mock

        super().setUp()
        self.env = mock.patch.dict(os.environ, {"DOCPACK_DATA_DIR": str(_tmp_root() / "data")})
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_clean_command(self):
        from docpack.__main__ import main

        f = corpus.gray_rgb_scan(self.dir / "scan.pdf")
        out = self.dir / "small.pdf"
        self.assertEqual(main(["clean", str(f), "-o", str(out)]), 0)
        self.assertLess(out.stat().st_size, f.stat().st_size)

    def test_merge_lock_from_env(self):
        import os
        from unittest import mock

        from docpack.__main__ import main

        a = corpus.plain(self.dir / "a.pdf", 1, "A")
        b = corpus.plain(self.dir / "b.pdf", 1, "B")
        out = self.dir / "both.pdf"
        with mock.patch.dict(os.environ, {"DOCPACK_OUT_PASSWORD": "pw-env"}):
            self.assertEqual(main(["merge", str(a), str(b), "-o", str(out), "--lock"]), 0)
        with self.assertRaises(pikepdf.PasswordError):
            pikepdf.open(out)
        pikepdf.open(out, password="pw-env").close()

    def test_lock_prompt_mismatch(self):
        import os
        from unittest import mock

        from docpack.__main__ import main

        a = corpus.plain(self.dir / "a.pdf", 1, "A")
        env = {k: v for k, v in os.environ.items() if k != "DOCPACK_OUT_PASSWORD"}
        with mock.patch.dict(os.environ, env, clear=True), mock.patch("getpass.getpass", side_effect=["one", "two"]):
            self.assertEqual(main(["clean", str(a), "--lock"]), 2)
        self.assertFalse((self.dir / "a_clean.pdf").exists())

    def test_option_flags(self):
        from docpack.__main__ import main

        f = corpus.metadata_heavy(self.dir / "m.pdf")
        out = self.dir / "kept.pdf"
        self.assertEqual(main(["clean", str(f), "-o", str(out), "--keep-info", "--remove-attachments", "--keep-scripts"]), 0)
        with pikepdf.open(out) as pdf:
            self.assertIn("/Author", pdf.docinfo)
            self.assertEqual(len(pdf.attachments), 0)
            self.assertIn("/OpenAction", pdf.Root)

    def test_output_survives_legacy_console_encoding(self):
        """Windows pipes default to cp1252: ✓ and → must not crash the CLI."""
        import io
        import sys
        from unittest import mock

        from docpack.__main__ import main

        f = corpus.gray_rgb_scan(self.dir / "scan.pdf", pages=1)
        raw = io.BytesIO()
        legacy = io.TextIOWrapper(raw, encoding="cp1252")
        with mock.patch.object(sys, "stdout", legacy):
            code = main(["clean", str(f), "-o", str(self.dir / "c.pdf")])
            legacy.flush()
        self.assertEqual(code, 0)
        self.assertIn(b"c.pdf", raw.getvalue())
