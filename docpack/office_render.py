"""Optional local Office rendering with LibreOffice WebAssembly and a private Node process."""
import io
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

from defusedxml.ElementTree import fromstring
from docpack.pdf_tools import check_pdf

ROOT = Path(__file__).resolve().with_name("office")
FORMATS = {"docx","pptx","xlsx","odt"}


def runtime():
    binary = ROOT / "node.exe"
    if not (ROOT / "node_modules/@matbee/libreoffice-converter/wasm/soffice.wasm").is_file():
        return None
    if binary.is_file():
        return str(binary)
    return shutil.which("node")


def render(data, source):
    binary = runtime()
    if not binary:
        raise ValueError("Layout rendering requires the Complete build.")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for name in archive.namelist():
            lower = name.lower()
            if any(token in lower for token in ("externallinks/","embeddings/","basic/","scripts/","connections.xml")):
                raise ValueError("Remove macros, linked data and embedded objects before rendering.")
            if lower.endswith(".rels"):
                for rel in fromstring(archive.read(name)):
                    if rel.get("TargetMode") == "External" and not rel.get("Type","").endswith("/hyperlink"):
                        raise ValueError("The document contains an external resource. Embed it before conversion.")
            if lower == "xl/workbook.xml" and any(
                el.get("state", "visible") != "visible" for el in fromstring(archive.read(name)).iter()
                if el.tag.endswith("}sheet")
            ):
                raise ValueError("Review hidden sheets before rendering this workbook.")
            if source == "xlsx" and lower.startswith("xl/worksheets/") and lower.endswith(".xml"):
                if any(el.tag.endswith("}f") for el in fromstring(archive.read(name)).iter()):
                    raise ValueError("Replace spreadsheet formulas with values before rendering.")
    env = {k:v for k,v in os.environ.items() if k.upper() in ("SYSTEMROOT","WINDIR","TEMP","TMP","LANG")}
    # A busy machine can stall WASM startup. Each attempt uses a fresh process.
    for timeout in (30, 60):
        try:
            result = subprocess.run(
                [binary, "--permission", "--allow-fs-read="+str(ROOT), "--allow-worker", str(ROOT/"render.mjs")],
                input=data, cwd=ROOT, env=env, capture_output=True,
                timeout=timeout, creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),
            )
            break
        except subprocess.TimeoutExpired:
            if timeout == 60:
                raise ValueError("Office rendering timed out twice. Split the file and retry.") from None
    if result.returncode or not result.stdout.startswith(b"%PDF-"):
        raise ValueError("Office rendering failed. Check the file and the bundled renderer.")
    check_pdf(result.stdout)
    return result.stdout
