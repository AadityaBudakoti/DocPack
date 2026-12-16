"""Read-only matching over the current workbench order, including repeated pages."""
import hashlib
from contextlib import ExitStack

import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageStat

from docpack.fsutil import long_path
from docpack.images import normalized_image


def find(pages, sources, query=None):
    if not 1 <= len(pages) <= (500 if query is None else 5000):
        raise ValueError("Use up to 500 pages for duplicate detection and 5,000 for search.")
    if query is not None:
        query = " ".join(query.casefold().split())
        if not query or len(query)>250:
            raise ValueError("Enter up to 250 characters.")
    docs, exact, samples, matches = {}, {}, [], []
    with ExitStack() as stack:
        for n, item in enumerate(pages):
            sid, idx = item["src"], item["index"]
            src = sources[sid]
            if src["kind"]=="pdf":
                if sid not in docs:
                    docs[sid] = stack.enter_context(pdfium.PdfDocument(long_path(src["path"]), password=src["password"] or None))
                    if query is None:
                        docs[sid].init_forms()
                page=docs[sid][idx]
                try:
                    if query is not None:
                        content = " ".join(page.get_textpage().get_text_bounded().casefold().split())
                        if query in content:
                            matches.append(n)
                        continue
                    scale = min(1.5, 1152/max(page.get_size()))
                    bitmap = page.render(scale=scale, rotation=item["rotate"], may_draw_forms=True)
                    image = bitmap.to_pil().convert("RGB")
                    bitmap.close()
                finally:
                    page.close()
            elif query is not None:
                continue
            else:
                pixels, alpha = normalized_image(src["path"],idx)
                image = Image.new("RGB",pixels.size,"white")
                image.paste(pixels.convert("RGB"),mask=alpha)
                image.thumbnail((1152,1152))
                if item["rotate"]:
                    image = image.rotate(-item["rotate"],expand=True)
            key = (image.size,hashlib.sha256(image.tobytes()).digest())
            if key in exact:
                matches.append(dict(first=exact[key],second=n,kind="same"))
                continue
            exact[key]=n
            sample = image.convert("L").resize((48,48),Image.Resampling.LANCZOS)
            if ImageStat.Stat(sample).stddev[0] < 4:
                continue
            ratio = image.width/image.height
            for k,r,other in samples:
                if abs(ratio/r-1)>.025:
                    continue
                diff = ImageStat.Stat(ImageChops.difference(sample,other))
                if diff.mean[0]<3 and diff.rms[0]<8:
                    matches.append(dict(first=k,second=n,kind="similar"))
                    break
            samples.append((n,ratio,sample))
    return matches
