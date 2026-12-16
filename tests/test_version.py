"""The version is written once, in docpack/__init__.py. Everything else reads it."""
import re
import tomllib
import unittest
from pathlib import Path

from docpack import __version__

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = {".git", "node_modules", "vendor", "tessdata", "__pycache__", ".pytest_cache", "dist", "build", ".venv", "venv"}
TEXT = {".py", ".md", ".html", ".iss", ".cs", ".ps1", ".toml", ".json", ".ts", ".tsx", ".mjs", ".js", ".bat", ".yml", ".txt"}
# Dependency pins such as python-pptx>=1.0.2 are not DocPack's version.
PIN = re.compile(r"(>=|<=|==|~=|<|>|\^|~)\s*$")


class VersionTests(unittest.TestCase):
    def test_semantic(self):
        self.assertRegex(__version__, r"^\d+\.\d+\.\d+$")

    def test_pyproject_reads_package(self):
        data = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf8"))
        self.assertNotIn("version", data["project"])
        self.assertIn("version", data["project"]["dynamic"])
        self.assertEqual(data["tool"]["setuptools"]["dynamic"]["version"], {"attr": "docpack.__version__"})

    def test_written_once(self):
        needle = re.compile(r"(?<![\d.])" + re.escape(__version__) + r"(?!\d|\.\d)")
        found = []
        for path in ROOT.rglob("*"):
            rel = path.relative_to(ROOT)
            if not path.is_file() or path.suffix not in TEXT or SKIP_DIRS.intersection(rel.parts):
                continue
            if rel.as_posix() in ("docpack/__init__.py", "packaging/version.iss") or path.name == "package-lock.json":
                continue
            for number, line in enumerate(path.read_text(encoding="utf8", errors="ignore").splitlines(), 1):
                for match in needle.finditer(line):
                    if not PIN.search(line[:match.start()]):
                        found.append(f"{rel}:{number}")
        self.assertEqual(found, [], "Read the version from docpack/__init__.py instead.")


if __name__ == "__main__":
    unittest.main()
