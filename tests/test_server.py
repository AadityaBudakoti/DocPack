"""The local server: token and Host/Origin checks, adding files, thumbnails, planning, export."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from docpack.server import create_server
from docpack.session import Session
from docpack.workers import WorkerPool
from tests import corpus

ROOT = Path(__file__).resolve().parent / "_tmp"


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        ROOT.mkdir(exist_ok=True)
        cls.dir = Path(tempfile.mkdtemp(prefix="srv-", dir=ROOT))
        cls.env = mock.patch.dict(os.environ, {"DOCPACK_DATA_DIR": str(cls.dir / "data")})
        cls.env.start()
        cls.pool = WorkerPool(2)
        cls.httpd, cls.ctx = create_server(Session(cls.pool))
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.ctx.port}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.pool.shutdown()
        cls.env.stop()
        shutil.rmtree(cls.dir, ignore_errors=True)

    def call(self, path, body=None, token=True, headers=None, raw=None):
        h = {"Content-Type": "application/json"}
        if token:
            h["X-DocPack-Token"] = self.ctx.token
        h.update(headers or {})
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(self.base + path, data=data, method="POST" if data is not None else "GET", headers=h)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read(), dict(e.headers)

    def j(self, *a, **k):
        code, body, _ = self.call(*a, **k)
        return code, json.loads(body)

    def test_workflow_contract(self):
        code, data = self.j("/api/workflows", {})
        self.assertEqual(code,200)
        self.assertIn("docx", data["routes"]["pdf"])
        self.assertEqual(self.call("/api/workflows", {}, token=False)[0],403)
        self.assertEqual(self.call("/api/process", raw=b"hello", token=False)[0],403)
        plan = {"source":"md","steps":["pdf"], "numbers":True}
        self.assertEqual(self.j("/api/workflows", {"action":"save","name":"Test","plan":plan})[0],200)
        self.assertEqual(self.j("/api/workflows", {})[1]["saved"]["Test"],plan)
        self.assertEqual(self.j("/api/workflows", {"action":"remove","name":"Test"})[0],200)
        code, data, _ = self.call("/api/process", raw=b"# Hello", headers={"X-DocPack-Plan":json.dumps(plan)})
        self.assertEqual(code,200)
        self.assertEqual(self.j("/api/process?action=inspect",raw=data)[1]["pages"],1)
        self.assertEqual(self.call("/api/process?action=preview",raw=data)[1][:4],b"\x89PNG")
        self.assertEqual(self.call("/api/process?action=compare",raw=data,headers={"X-DocPack-Plan":'{"split":0}'})[0],400)

    def test_manual_and_stale_approval(self):
        status, body, headers = self.call("/manual",token=False)
        self.assertEqual(status,200)
        self.assertIn(b"Your first PDF",body)
        self.assertNotIn(self.ctx.token.encode(),body)
        self.assertEqual(self.call("/api/approve",dict(token="expired"))[0],400)

    def test_library_round_trip(self):
        url = "/api/process?action=library"
        def request(op, body=b".", **settings):
            return self.call(url, raw=body, headers={"X-DocPack-Plan":json.dumps(dict(op=op, **settings))})
        self.assertEqual(self.call(url, raw=b".", token=False)[0], 403)
        status, saved, _ = request("store", b"session", title="Draft", kind="session")
        self.assertEqual(status, 200)
        key = json.loads(saved)[0]["id"]
        self.assertEqual(request("load", id=key)[1], b"session")
        self.assertEqual(request("remove", id=key)[1], b"[]")
        self.assertEqual(request("load", id=key)[0], 400)

    def test_conversions(self):
        path = "/api/convert?from=md&to=pptx"
        content = b"# First\nText\n---\n# Second"
        self.assertEqual(self.call(path, raw=content, token=False)[0], 403)
        code, deck, _ = self.call(path, raw=content)
        self.assertEqual(code, 200)
        for target in ("md", "pdf"):
            code, result, _ = self.call("/api/convert?from=pptx&to=" + target, raw=deck)
            self.assertEqual(code, 200)
            if target == "pdf":
                code, result, _ = self.call("/api/convert?from=pdf&to=md", raw=result)
                self.assertEqual(code, 200)
            self.assertIn(b"First", result)
            self.assertIn(b"Second", result)
        self.assertEqual(self.call(path, raw=b"")[0], 400)

    def test_security(self) -> None:
        self.assertEqual(self.call("/api/state", token=False)[0], 403)
        self.assertEqual(self.call("/api/state", headers={"X-DocPack-Token": "wrong"})[0], 403)
        self.assertEqual(self.call("/api/state", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.call("/api/add", {"paths": []}, headers={"Origin": "https://evil.example"})[0], 403)
        self.assertEqual(self.call("/api/health", token=False)[0], 200)

    def test_flow(self) -> None:
        a = corpus.plain(self.dir / "a.pdf", 3, "A")
        code, res = self.j("/api/add", {"paths": [str(a)]})
        self.assertEqual(code, 200)
        sid = res["added"][0]["id"]
        code, png, headers = self.call(f"/api/thumb?src={sid}&page=0&w=120")
        self.assertEqual(code, 200)
        self.assertTrue(png.startswith(b"\x89PNG"))
        self.assertIn("X-DocPack-Blank", headers)
        code, v = self.j("/api/validate-ranges", {"ranges": "1-2, 9", "pages": 3})
        self.assertFalse(v["ok"])
        self.assertEqual(v["position"], 5)
        spec = {"mode": "split", "pages": [{"src": sid, "index": i} for i in range(3)], "split": {"by": "single"}}
        code, plan = self.j("/api/plan", {"spec": spec})
        self.assertEqual([o["name"] for o in plan["outputs"]], ["a_page_001.pdf", "a_page_002.pdf", "a_page_003.pdf"])
        code, res = self.j("/api/export", {"spec": spec})
        self.assertEqual(code, 200)
        for _ in range(400):
            job = self.j("/api/job")[1]["job"]
            if job["status"] != "running":
                break
            time.sleep(0.05)
        self.assertEqual(job["status"], "done", job)
        self.assertTrue((self.dir / "a_page_003.pdf").exists())

    def test_clean_and_lock_flow(self) -> None:
        import pikepdf

        f = corpus.gray_rgb_scan(self.dir / "scan.pdf")
        sid = self.j("/api/add", {"paths": [str(f)]})[1]["added"][0]["id"]
        spec = {"mode": "clean", "pages": [{"src": sid, "index": i} for i in range(2)],
                "options": {"lock": {"password": "x1-Lock"}}}
        code, plan = self.j("/api/plan", {"spec": spec})
        self.assertEqual([o["name"] for o in plan["outputs"]], ["scan_clean.pdf"])
        self.assertEqual(self.j("/api/export", {"spec": spec})[0], 200)
        for _ in range(400):
            job = self.j("/api/job")[1]["job"]
            if job["status"] != "running":
                break
            time.sleep(0.05)
        self.assertEqual(job["status"], "done", job)
        out = self.dir / "scan_clean.pdf"
        with self.assertRaises(pikepdf.PasswordError):
            pikepdf.open(out)
        pikepdf.open(out, password="x1-Lock").close()
        self.assertNotIn(b"x1-Lock", self.call("/api/state")[1])
        self.assertNotIn(b"x1-Lock", self.call("/api/job")[1])

    def test_drop_upload_is_a_private_copy(self) -> None:
        data = corpus.jpeg(self.dir / "photo.jpg").read_bytes()
        code, body, _ = self.call("/api/upload?name=photo.jpg", raw=data, headers={"Content-Type": "application/octet-stream"})
        res = json.loads(body)
        self.assertEqual(code, 200)
        added = res["added"][0]
        self.assertTrue(added["uploaded"])
        self.assertTrue(added["path"].startswith(str(self.dir / "data" / "session")))


if __name__ == "__main__":
    unittest.main()
