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
            return e.code, e.read(), dict(e.headers)

    def j(self, *a, **k):
        code, body, _ = self.call(*a, **k)
        return code, json.loads(body)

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
