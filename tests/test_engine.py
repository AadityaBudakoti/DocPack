"""DocPack engine: inspection, assembly, the integrity check, splitting and safe output."""

from __future__ import annotations

import os
import shutil
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import pikepdf

from docpack import assemble, guard
from docpack.fsutil import TEMP_RE, discard_temp, promote, sanitize_name
from docpack.images import embedded_image_digest, image_ref
from docpack.inspect import inspect_file
from docpack.ranges import RangeError, parse_ranges
from docpack.session import ExportError, Session
from docpack.workers import WorkerPool
from tests import corpus

ROOT = Path(__file__).resolve().parent / "_tmp"


def _src(path: Path, sid: str, password: str | None = None) -> dict:
    info = inspect_file(str(path), password)
    return {"path": str(path), "kind": info.get("kind"), "name": path.name, "password": password, "flags": info.get("flags", [])}


def _check(out: Path, plan: dict, sources: dict) -> list[str]:
    return guard.structure_check(str(out), plan) + guard.check_pages(str(out), plan, sources, 0, len(plan["pages"]))


class TmpCase(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = Path(tempfile.mkdtemp(prefix="dp-", dir=_tmp_root()))

    def tearDown(self) -> None:
        shutil.rmtree(self.dir, ignore_errors=True)


def _tmp_root() -> Path:
    ROOT.mkdir(exist_ok=True)
    return ROOT


class RangeTests(unittest.TestCase):
    def test_examples(self) -> None:
        self.assertEqual(parse_ranges("1-4, 6, 9-10, 12-end", 13).pages, [0, 1, 2, 3, 5, 8, 9, 11, 12])
        self.assertEqual(parse_ranges("5-3", 6).pages, [4, 3, 2])
        self.assertEqual(parse_ranges("end, end-2", 10).pages, [9, 7])
        self.assertEqual(parse_ranges("1-3；5", 6).pages, [0, 1, 2, 4])  # full-width semicolon
        self.assertEqual(parse_ranges("2,2,3", 5).duplicates, [1])

    def test_errors_point_at_the_problem(self) -> None:
        with self.assertRaises(RangeError) as e:
            parse_ranges("1-3, 99", 40)
        self.assertIn("99", str(e.exception))
        self.assertEqual(e.exception.position, 5)
        for bad in ("", "0", "a-b", "1,,2", "3-"):
            with self.assertRaises(RangeError):
                parse_ranges(bad, 10)


class NameTests(TmpCase):
    def test_sanitize(self) -> None:
        self.assertEqual(sanitize_name("a/b:c?.pdf"), "a_b_c_.pdf")
        self.assertEqual(sanitize_name("CON.pdf"), "CON_.pdf")
        self.assertEqual(sanitize_name("  report. "), "report")
        self.assertLessEqual(len(sanitize_name("x" * 400 + ".pdf")), 180)

    def test_promote_never_overwrites(self) -> None:
        (self.dir / "out.pdf").write_bytes(b"mine")
        t = self.dir / ".dp-0123456789ab-abcdef.part"
        t.write_bytes(b"new")
        final = promote(t, self.dir, "out.pdf")
        self.assertEqual(final.name, "out (1).pdf")
        self.assertEqual((self.dir / "out.pdf").read_bytes(), b"mine")
        with self.assertRaises(ValueError):
            discard_temp(self.dir / "out.pdf")
        self.assertTrue(TEMP_RE.match(t.name))


class InspectTests(TmpCase):
    def test_flags(self) -> None:
        d = self.dir
        self.assertEqual(inspect_file(str(corpus.plain(d / "a.pdf", 3, "A", bookmarks=True)))["flags"], ["bookmarks"])
        f = inspect_file(str(corpus.form(d / "f.pdf", [("name", "Ann")])))
        self.assertIn("forms", f["flags"])
        s = inspect_file(str(corpus.form(d / "s.pdf", [("name", "Ann")], signed=True)))
        self.assertIn("signed", s["flags"])
        x = inspect_file(str(corpus.form(d / "x.pdf", [("q", "1")], xfa=True)))
        self.assertIn("xfa", x["flags"])

    def test_password_and_restrictions(self) -> None:
        base = corpus.plain(self.dir / "b.pdf", 2, "B")
        enc = corpus.encrypted(self.dir / "e.pdf", base, allow_assembly=False)
        self.assertTrue(inspect_file(str(enc))["needs_password"])
        wrong = inspect_file(str(enc), "nope")
        self.assertTrue(wrong["needs_password"] and wrong["wrong_password"])
        user = inspect_file(str(enc), "pw")
        self.assertIn("assembly_restricted", user["flags"])
        owner = inspect_file(str(enc), "own")
        self.assertNotIn("assembly_restricted", owner["flags"])

    def test_damaged_is_repaired_and_flagged(self) -> None:
        base = corpus.plain(self.dir / "b.pdf", 3, "B")
        info = inspect_file(str(corpus.damaged(self.dir / "d.pdf", base)))
        self.assertEqual(len(info["pages"]), 3)
        self.assertIn("repaired", info["flags"])

    def test_type_by_content_not_extension(self) -> None:
        p = corpus.jpeg(self.dir / "photo.pdf")  # a JPEG named .pdf
        self.assertEqual(inspect_file(str(p))["kind"], "image")
        (self.dir / "notes.txt").write_text("hello")
        self.assertIn("isn't one of them", inspect_file(str(self.dir / "notes.txt"))["error"])

    def test_images(self) -> None:
        self.assertEqual(inspect_file(str(corpus.jpeg(self.dir / "r.jpg", orientation=6)))["pages"][0]["rotate"], 90)
        self.assertEqual(len(inspect_file(str(corpus.tiff_pages(self.dir / "t.tif", 3)))["pages"]), 3)


class BuildAndCheckTests(TmpCase):
    def test_merge_reorder_rotate_passes_check(self) -> None:
        a = corpus.plain(self.dir / "a.pdf", 3, "Alpha")
        b = corpus.plain(self.dir / "b.pdf", 2, "Bravo", size=corpus.A4, rotate=90)
        sources = {"a": _src(a, "a"), "b": _src(b, "b")}
        spec = {"pages": [{"src": "b", "index": 1, "rotate": 0}, {"src": "a", "index": 0, "rotate": 90},
                          {"src": "a", "index": 2, "rotate": 0}, {"src": "b", "index": 0, "rotate": 270}], "sources": sources}
        out = self.dir / "out.pdf"
        plan = assemble.build(spec, str(out))
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            self.assertEqual([int(p.obj.get("/Rotate", 0)) for p in pdf.pages], [90, 90, 0, 0])
            with pdf.open_outline() as ol:
                self.assertEqual([i.title for i in ol.root], ["b", "a"])

    def test_check_catches_wrong_page(self) -> None:
        a = corpus.plain(self.dir / "a.pdf", 3, "Alpha")
        sources = {"a": _src(a, "a")}
        spec = {"pages": [{"src": "a", "index": 0}, {"src": "a", "index": 1}], "sources": sources}
        out = self.dir / "out.pdf"
        plan = assemble.build(spec, str(out))
        plan["pages"][1]["index"] = 2  # pretend the builder put the wrong page there
        problems = _check(out, plan, sources)
        self.assertEqual(len(problems), 1)
        self.assertIn("Page 2 doesn't match page 3", problems[0])

    def test_check_catches_missing_page_and_rotation(self) -> None:
        a = corpus.plain(self.dir / "a.pdf", 3, "Alpha")
        sources = {"a": _src(a, "a")}
        out = self.dir / "out.pdf"
        plan = assemble.build({"pages": [{"src": "a", "index": 0}, {"src": "a", "index": 1}], "sources": sources}, str(out))
        plan["pages"].append({"kind": "pdf", "src": "a", "index": 2, "rotate": 0})
        self.assertIn("should have 3", guard.structure_check(str(out), plan)[0])
        plan["pages"].pop()
        plan["pages"][0]["rotate"] = 90
        self.assertTrue(guard.check_pages(str(out), plan, sources, 0, 2))

    def test_split_of_one_file_keeps_forms_links_bookmarks(self) -> None:
        f = corpus.form(self.dir / "f.pdf", [("name", "Ann"), ("city", "Dehradun"), ("zip", "248001")], pages=3)
        sources = {"f": _src(f, "f")}
        out = self.dir / "out.pdf"
        plan = assemble.build({"pages": [{"src": "f", "index": 2}, {"src": "f", "index": 0}], "sources": sources}, str(out))
        self.assertTrue(plan["forms_kept"])
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            names = sorted(str(fl.T) for fl in pdf.Root.AcroForm.Fields)
        self.assertEqual(names, ["name", "zip"])  # "city" was on the page left out

        l = corpus.plain(self.dir / "l.pdf", 3, "Linked", links=True, bookmarks=True)
        sources = {"l": _src(l, "l")}
        plan = assemble.build({"pages": [{"src": "l", "index": 0}, {"src": "l", "index": 1}], "sources": sources}, str(out))
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            links = pdf.pages[0].obj.Annots
            self.assertEqual(len(links), 1, "the link to the removed page 3 is gone, the named link stays")
            with pdf.open_outline() as ol:
                self.assertEqual([i.title for i in ol.root], ["Chapter 1", "Chapter 2"])
        self.assertTrue(any("link" in n for n in plan["notes"]))

    def test_merge_flattens_forms_and_remaps_links(self) -> None:
        f1 = corpus.form(self.dir / "f1.pdf", [("name", "Ann")])
        f2 = corpus.form(self.dir / "f2.pdf", [("name", "Bob")])
        l = corpus.plain(self.dir / "l.pdf", 3, "Linked", links=True)
        sources = {"1": _src(f1, "1"), "2": _src(f2, "2"), "l": _src(l, "l")}
        spec = {"pages": [{"src": "l", "index": 1}, {"src": "1", "index": 0}, {"src": "2", "index": 0}, {"src": "l", "index": 0}], "sources": sources}
        out = self.dir / "out.pdf"
        plan = assemble.build(spec, str(out))
        self.assertEqual(plan["expected_widgets"], 0)
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            self.assertIsNone(pdf.Root.get("/AcroForm"))
            links = pdf.pages[3].obj.Annots
            self.assertEqual(len(links), 1, "link to page 3 (not included) dropped; named link to page 2 kept")
            self.assertEqual(links[0].Dest[0].objgen, pdf.pages[0].objgen)
        self.assertTrue(any("form fields were made part of the page" in n for n in plan["notes"]))

    def test_signed_document_signature_removed_look_kept(self) -> None:
        s = corpus.form(self.dir / "s.pdf", [("name", "Ann")], signed=True)
        a = corpus.plain(self.dir / "a.pdf", 1, "A")
        sources = {"s": _src(s, "s"), "a": _src(a, "a")}
        out = self.dir / "out.pdf"
        plan = assemble.build({"pages": [{"src": "a", "index": 0}, {"src": "s", "index": 1}], "sources": sources}, str(out))
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            self.assertIsNone(pdf.Root.get("/AcroForm"))
        self.assertTrue(any("signature was removed" in n for n in plan["notes"]))

    def test_encrypted_source_with_password(self) -> None:
        base = corpus.plain(self.dir / "b.pdf", 2, "B")
        enc = corpus.encrypted(self.dir / "e.pdf", base)
        sources = {"e": _src(enc, "e", "pw")}
        out = self.dir / "out.pdf"
        plan = assemble.build({"pages": [{"src": "e", "index": 1}], "sources": sources}, str(out))
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            self.assertFalse(pdf.is_encrypted)
        self.assertTrue(any("isn't password-protected" in n for n in plan["notes"]))

    def test_images_are_lossless(self) -> None:
        j = corpus.jpeg(self.dir / "p.jpg", orientation=6)
        png = corpus.png_alpha(self.dir / "a.png")
        tif = corpus.tiff_pages(self.dir / "t.tif", 2)
        bit = corpus.one_bit(self.dir / "b.png")
        sources = {k: _src(p, k) for k, p in {"j": j, "p": png, "t": tif, "b": bit}.items()}
        spec = {"pages": [{"src": "j", "index": 0}, {"src": "p", "index": 0}, {"src": "t", "index": 1}, {"src": "b", "index": 0}], "sources": sources}
        out = self.dir / "out.pdf"
        plan = assemble.build(spec, str(out))
        self.assertEqual(_check(out, plan, sources), [])
        with pikepdf.open(out) as pdf:
            self.assertEqual(int(pdf.pages[0].obj.Rotate), 90, "camera rotation via /Rotate, JPEG untouched")
            self.assertEqual(embedded_image_digest(pdf.pages[0].obj).digest, image_ref(str(j), 0).digest)
            self.assertIsNotNone(pdf.pages[1].obj.Resources.XObject.Im0.get("/SMask"))

    def test_image_check_catches_a_changed_image(self) -> None:
        j = corpus.jpeg(self.dir / "p.jpg")
        sources = {"j": _src(j, "j")}
        out = self.dir / "out.pdf"
        plan = assemble.build({"pages": [{"src": "j", "index": 0}], "sources": sources}, str(out))
        corpus.jpeg(j, color=(0, 0, 0))  # the image changed after it was embedded
        self.assertIn("image doesn't match", guard.check_pages(str(out), plan, sources, 0, 1)[0])


class SessionTests(TmpCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.pool = WorkerPool(2)
        cls.env = mock.patch.dict(os.environ, {"DOCPACK_DATA_DIR": str(_tmp_root() / "data")})
        cls.env.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.pool.shutdown()
        cls.env.stop()

    def session(self) -> Session:
        return Session(self.pool)

    def wait(self, s: Session) -> dict:
        for _ in range(600):
            if s.job and s.job.status != "running":
                return s.job.public()
            time.sleep(0.05)
        self.fail("export never finished")

    def test_merge_export_end_to_end(self) -> None:
        s = self.session()
        a = corpus.plain(self.dir / "a.pdf", 2, "A")
        img = corpus.jpeg(self.dir / "scan.jpg")
        res = s.add([str(a), str(img), str(a)])
        self.assertEqual(len(res["added"]), 2)
        self.assertEqual(res["skipped"][0]["reason"], "Already added.")
        ia, ii = (x["id"] for x in res["added"])
        before = a.read_bytes()
        s.start_export({"mode": "merge", "pages": [{"src": ii, "index": 0}, {"src": ia, "index": 1, "rotate": 90}], "output": {"name": "Bundle"}})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        self.assertEqual(job["results"][0]["name"], "Bundle.pdf")
        self.assertEqual(a.read_bytes(), before, "sources are never written")
        self.assertEqual([n for n in os.listdir(self.dir) if n.startswith(".dp-")], [])
        thumb = s.thumbnail(ia, 0)
        self.assertTrue(thumb["png"].startswith(b"\x89PNG"))

    def test_split_modes_and_names(self) -> None:
        s = self.session()
        p = corpus.plain(self.dir / "doc.pdf", 5, "D", bookmarks=True)
        sid = s.add([str(p)])["added"][0]["id"]
        pages = [{"src": sid, "index": i} for i in range(5)]
        names = lambda plans: [o.name for o in plans]  # noqa: E731
        self.assertEqual(names(s.plan_outputs({"mode": "split", "pages": pages, "split": {"by": "every", "every": 2}})),
                         ["doc_part_001.pdf", "doc_part_002.pdf", "doc_part_003.pdf"])
        self.assertEqual(names(s.plan_outputs({"mode": "split", "pages": pages, "split": {"by": "ranges", "ranges": "1-2, 5", "per_range": True}})),
                         ["doc_p001-002.pdf", "doc_p005.pdf"])
        self.assertEqual(len(s.plan_outputs({"mode": "split", "pages": pages, "split": {"by": "single"}})), 5)
        chapters = s.plan_outputs({"mode": "split", "pages": pages, "split": {"by": "bookmarks"}})
        self.assertEqual(names(chapters)[:2], ["01_Chapter 1.pdf", "02_Chapter 2.pdf"])
        with self.assertRaises(ExportError):
            s.plan_outputs({"mode": "split", "pages": pages, "split": {"by": "ranges", "ranges": "1-9"}})
        s.start_export({"mode": "split", "pages": pages, "split": {"by": "every", "every": 2}})
        job = self.wait(s)
        self.assertEqual(job["status"], "done", job)
        self.assertEqual(sorted(n for n in os.listdir(self.dir) if n.startswith("doc_part")), ["doc_part_001.pdf", "doc_part_002.pdf", "doc_part_003.pdf"])

    def test_refusals(self) -> None:
        s = self.session()
        sig = corpus.form(self.dir / "s.pdf", [("n", "x")], signed=True)
        xfa = corpus.form(self.dir / "x.pdf", [("n", "x")], xfa=True)
        enc = corpus.encrypted(self.dir / "e.pdf", corpus.plain(self.dir / "b.pdf", 1, "B"))
        ids = {x["name"]: x["id"] for x in s.add([str(sig), str(xfa), str(enc)])["added"]}
        with self.assertRaisesRegex(ExportError, "digitally signed"):
            s.plan_outputs({"pages": [{"src": ids["s.pdf"], "index": 0}]})
        s.plan_outputs({"pages": [{"src": ids["s.pdf"], "index": 0}], "include_signed": [ids["s.pdf"]]})
        with self.assertRaisesRegex(ExportError, "XFA"):
            s.plan_outputs({"pages": [{"src": ids["x.pdf"], "index": 0}]})
        with self.assertRaisesRegex(ExportError, "locked"):
            s.plan_outputs({"pages": [{"src": ids["e.pdf"], "index": 0}]})
        self.assertEqual(s.unlock(ids["e.pdf"], "pw")["needs_password"], False)
        s.plan_outputs({"pages": [{"src": ids["e.pdf"], "index": 0}]})

    def test_source_changed_after_adding_fails_without_output(self) -> None:
        s = self.session()
        p = corpus.plain(self.dir / "doc.pdf", 2, "D")
        sid = s.add([str(p)])["added"][0]["id"]
        time.sleep(0.01)
        corpus.plain(p, 3, "Changed")
        s.start_export({"pages": [{"src": sid, "index": 0}]})
        job = self.wait(s)
        self.assertEqual(job["status"], "failed")
        self.assertIn("changed after you added it", job["results"][0]["error"])
        self.assertEqual([n for n in os.listdir(self.dir) if n != "doc.pdf"], [])

    def test_failed_check_writes_nothing(self) -> None:
        s = self.session()
        p = corpus.plain(self.dir / "doc.pdf", 2, "D")
        sid = s.add([str(p)])["added"][0]["id"]
        with mock.patch.object(guard, "check_pages", return_value=["Page 1 doesn't match page 1 of doc.pdf."]):
            s.pool = _InlinePool()
            s.start_export({"pages": [{"src": sid, "index": 0}]})
            job = self.wait(s)
        self.assertEqual(job["status"], "failed")
        self.assertIn("didn't pass the check", job["results"][0]["error"])
        self.assertEqual(sorted(os.listdir(self.dir)), ["doc.pdf"])


def _crash() -> None:
    os._exit(3)  # what a parser segfault looks like from outside


def _hang() -> None:
    time.sleep(60)


def _ok() -> int:
    return 42


class WorkerIsolationTests(unittest.TestCase):
    def test_crash_and_hang_only_kill_a_worker(self) -> None:
        from docpack.workers import WorkerFailed

        pool = WorkerPool(1)
        try:
            with self.assertRaisesRegex(WorkerFailed, "crashed"):
                pool.run(_crash)
            self.assertEqual(pool.run(_ok), 42)
            t0 = time.time()
            with self.assertRaisesRegex(WorkerFailed, "too long"):
                pool.run(_hang, timeout=1)
            self.assertLess(time.time() - t0, 10)
            self.assertEqual(pool.run(_ok), 42)
        finally:
            pool.shutdown()


class _InlinePool:
    """Runs tasks in-process so a test can patch the checker."""

    size = 1

    def run(self, fn, *args, timeout=None):
        return fn(*args)

    def map(self, fn, arglists, timeout=None):
        return [fn(*a) for a in arglists]


if __name__ == "__main__":
    unittest.main()
