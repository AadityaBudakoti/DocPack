"""Run from the repository root with the build venv and matching embedded Python."""
import argparse
from pathlib import Path
import shutil
import sys
import zipfile


def copy(src, dst):
    if src.is_dir():
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "node_modules"))
    else:
        shutil.copy2(src, dst)


def build(args):
    edition = "Complete" if args.node else "Standard"
    root = args.stage / ("DocPack-" + edition)
    root.mkdir(parents=True, exist_ok=False)
    runtime = root / "runtime"
    copy(args.embedded, runtime)
    lib = Path(sys.prefix) / "Lib/site-packages"
    include = ("pil", "pikepdf", "lxml", "packaging", "pypdfium2", "tesserocr", "pptx", "python_pptx",
               "reportlab", "xlsxwriter", "charset_normalizer", "typing_extensions", "cffi", "_cffi",
               "cryptography", "pycparser", "pdfplumber", "pdfminer", "openpyxl", "et_xmlfile",
               "defusedxml", "pypandoc")
    for dep in lib.iterdir():
        if dep.name.lower().startswith(include):
            copy(dep, runtime / dep.name)
    py = f"python{sys.version_info.major}{sys.version_info.minor}"
    if not (runtime / (py + ".zip")).exists():
        raise ValueError("Use the same embedded Python version as the build environment.")
    (runtime / (py+"._pth")).write_text(f"{py}.zip\n.\n..\n")
    copy(Path("docpack"), root / "docpack")
    for item in ("LICENSE", "README.md", "GUIDE.md", "THIRD_PARTY.md"):
        copy(Path(item), root / item)
    copy(Path("docs"), root / "docs")
    if args.node:
        office = root / "docpack/office"
        copy(args.node, office / "node.exe")
        copy(args.node_license, office / "node-LICENSE.txt")
        copy(Path("docpack/office/node_modules"), office / "node_modules")
    (root / "DocPack.bat").write_text(
        '@echo off\nsetlocal\ncd /d "%~dp0"\n"runtime\\python.exe" -B -m docpack %*\nif errorlevel 1 pause\n')
    import subprocess
    import os
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([str(csc), "/nologo", "/target:winexe", "/win32icon:"+str(Path("packaging/docpack.ico").resolve()),
                    "/out:"+str((root/"DocPack.exe").resolve()), str(Path("packaging/Launcher.cs").resolve())],check=True)
    subprocess.run([str((root/"DocPack.exe").resolve()), "--self-test"], check=True, timeout=120)
    args.output.mkdir(parents=True, exist_ok=True)
    archive = args.output / f"DocPack-{edition}-Windows-x64-1.0.1.zip"
    with zipfile.ZipFile(archive, "x", zipfile.ZIP_DEFLATED, compresslevel=2) as z:
        for path in sorted(root.rglob("*")):
            if path.is_file():
                z.write(path, path.relative_to(args.stage))
    with zipfile.ZipFile(archive) as z:
        if z.testzip():
            raise ValueError("Archive verification failed.")
    print(archive, archive.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("embedded", "stage", "output", "node", "node-license"):
        parser.add_argument("--"+name, type=Path, required=not name.startswith("node"))
    opts = parser.parse_args()
    if bool(opts.node) != bool(opts.node_license):
        parser.error("Supply both --node and --node-license for Complete.")
    build(opts)
