"""Check the installed runtime without opening user files or registering the app."""
import io
import os
from pathlib import Path
import tempfile
import threading
from urllib.request import urlopen


def main():
    import pikepdf
    from tesserocr import PyTessBaseAPI
    from docpack import ocr, office_render
    from docpack.convert import convert
    from docpack.revise import revise
    from docpack.server import create_server

    with tempfile.TemporaryDirectory() as tmp:
        os.environ["DOCPACK_DATA_DIR"] = tmp
        with PyTessBaseAPI(path=str(ocr.DATA), lang="eng+hin"):
            pass
        pdf = convert(b"# DocPack test", "md", "pdf")
        data = revise(pdf, {"mode":"repair"})
        with pikepdf.open(io.BytesIO(data)) as doc:
            if len(doc.pages) != 1:
                raise RuntimeError("PDF conversion failed")
        if (office_render.ROOT/"node.exe").exists() and not office_render.runtime():
            raise RuntimeError("Office runtime missing")
        fixture = Path(tmp)/"sample.pdf"
        fixture.write_bytes(data)
        server, ctx = create_server()
        thread = threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            src = ctx.session.add([str(fixture)])["added"][0]
            if not ctx.session.thumbnail(src["id"], 0, 220)["png"]:
                raise RuntimeError("Page render failed")
            for path in ("/", "/app.js", "/app.css", "/manual"):
                with urlopen(f"http://127.0.0.1:{ctx.port}"+path,timeout=10) as response:
                    if len(response.read()) < 500:
                        raise RuntimeError("Missing resource: "+path)
        finally:
            server.shutdown()
            server.server_close()
            ctx.session.pool.shutdown()
    print("DocPack self-test passed")


if __name__ == "__main__":
    main()
