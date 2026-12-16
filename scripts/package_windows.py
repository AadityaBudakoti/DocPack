"""Run from the repository root with the build venv and matching embedded Python."""
import argparse
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from docpack import __version__  # noqa: E402  The only place the version is written.

TIMESTAMP = "http://timestamp.digicert.com"


def copy(src, dst):
    if src.is_dir():
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "node_modules"))
    else:
        shutil.copy2(src, dst)


def version_parts():
    parts = __version__.split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise ValueError(f"Use a MAJOR.MINOR.PATCH version in docpack/__init__.py, not {__version__!r}.")
    return parts


def sign(args, path):
    """Sign with a certificate from the Windows certificate store, chosen by SHA-1 thumbprint."""
    if not args.sign_thumbprint:
        return
    import subprocess
    subprocess.run([args.signtool, "sign", "/fd", "sha256", "/sha1", args.sign_thumbprint,
                    "/tr", args.timestamp, "/td", "sha256", str(path)], check=True)
    subprocess.run([args.signtool, "verify", "/pa", str(path)], check=True)


def build(args):
    version_parts()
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
    with tempfile.TemporaryDirectory() as tmp:
        stamp = Path(tmp) / "Version.cs"
        stamp.write_text("using System.Reflection;\n"
                         f'[assembly: AssemblyVersion("{__version__}.0")]\n'
                         f'[assembly: AssemblyFileVersion("{__version__}.0")]\n'
                         f'[assembly: AssemblyInformationalVersion("{__version__}")]\n', encoding="utf8")
        subprocess.run([str(csc), "/nologo", "/target:winexe", "/win32icon:"+str(Path("packaging/docpack.ico").resolve()),
                        "/out:"+str((root/"DocPack.exe").resolve()), str(Path("packaging/Launcher.cs").resolve()),
                        str(stamp)], check=True)
    sign(args, root / "DocPack.exe")
    subprocess.run([str((root/"DocPack.exe").resolve()), "--self-test"], check=True, timeout=120)
    Path("packaging/version.iss").write_text(f'#define AppVersion "{__version__}"\n', encoding="utf8")
    if not args.skip_archive:
        archive(args, edition)


def archive(args, edition):
    """Zip a finished stage. Run separately after replacing DocPack.exe with a signed copy."""
    root = args.stage / ("DocPack-" + edition)
    if not (root / "DocPack.exe").is_file():
        raise ValueError(f"Build the {edition} stage first.")
    args.output.mkdir(parents=True, exist_ok=True)
    target = args.output / f"DocPack-{edition}-Windows-x64-{__version__}.zip"
    with zipfile.ZipFile(target, "x", zipfile.ZIP_DEFLATED, compresslevel=2) as z:
        for path in sorted(root.rglob("*")):
            if path.is_file():
                z.write(path, path.relative_to(args.stage))
    with zipfile.ZipFile(target) as z:
        if z.testzip():
            raise ValueError("Archive verification failed.")
    print(target, target.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("embedded", "stage", "output", "node", "node-license"):
        parser.add_argument("--"+name, type=Path, required=name in ("stage", "output"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--skip-archive", action="store_true", help="Build and self-test the stage but don't zip it.")
    mode.add_argument("--archive-only", choices=("Complete", "Standard"), help="Zip a stage that was built earlier.")
    parser.add_argument("--sign-thumbprint", help="SHA-1 thumbprint of a code signing certificate in the Windows store.")
    parser.add_argument("--signtool", default="signtool.exe")
    parser.add_argument("--timestamp", default=TIMESTAMP)
    opts = parser.parse_args()
    if opts.archive_only:
        archive(opts, opts.archive_only)
        sys.exit()
    if not opts.embedded:
        parser.error("--embedded is required to build a stage.")
    if bool(opts.node) != bool(opts.node_license):
        parser.error("Supply both --node and --node-license for Complete.")
    build(opts)
