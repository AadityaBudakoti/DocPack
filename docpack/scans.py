"""Read, edit and verify submission copies in a worker, without filesystem access."""
from __future__ import annotations

import io
import json
import math
from statistics import pvariance

import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps

from docpack import submissions
from docpack.pdf_tools import check_pdf, features
from docpack.visual import render

MAX_PIXELS = 25000000
RESAMPLE = Image.Resampling.LANCZOS


def _image(data):
    with Image.open(io.BytesIO(data)) as image:
        if image.format not in ("JPEG","PNG","BMP","TIFF","WEBP"):
            raise ValueError("Choose a JPEG, PNG, BMP, TIFF, WebP or PDF.")
        if getattr(image, "n_frames", 1) != 1:
            raise ValueError("Separate the frames before preparing this image.")
        if image.width*image.height > MAX_PIXELS or max(image.size)>16000:
            raise ValueError("Choose an image up to 25 MP and 16,000 px on either side.")
        fmt = "jpg" if image.format=="JPEG" else image.format.lower()
        fixed = ImageOps.exif_transpose(image)
        if "A" in fixed.getbands() or "transparency" in fixed.info:
            rgba = fixed.convert("RGBA")
            out = Image.new("RGB", fixed.size, "white")
            out.paste(rgba, mask=rgba.getchannel("A"))
        else:
            out = fixed.convert("RGB")
        out.info.clear()
        return out, fmt


def facts(data, rules):
    if b"%PDF-" in data[:1024] and not data.startswith((b"\xff\xd8",b"\x89PNG")):
        try:
            with pikepdf.open(io.BytesIO(data)) as pdf:
                if not 1 <= len(pdf.pages) <= 1000:
                    raise ValueError("Use a PDF with 1 to 1,000 pages.")
                info = dict(format="pdf", pages=len(pdf.pages), encrypted=pdf.is_encrypted,
                            signed=features(pdf)["signed"])
        except pikepdf.PasswordError:
            info = dict(format="pdf", pages=0, encrypted=True)
    else:
        img, fmt = _image(data)
        info = dict(format=fmt,width=img.width,height=img.height,pages=1)
    info["bytes"] = len(data)
    info["issues"] = submissions.issues(info, rules)
    return info


def deskew_angle(image):
    """Estimate skew using the variance of horizontal ink projections."""
    small = image.convert("L")
    small.thumbnail((850,850))
    if min(small.size)<80:
        return 0
    ink = small.point(lambda x: 255 if x < 155 else 0)
    fraction = ink.histogram()[255]/(ink.width*ink.height)
    if not .002 < fraction < .45:
        return 0

    def score(angle):
        tilted = ink.rotate(angle, resample=Image.Resampling.BILINEAR, fillcolor=0)
        return pvariance(tilted.resize((1,ink.height),Image.Resampling.BOX).tobytes())

    original = score(0)
    best = max(range(-6,7),key=score)
    fine = max([best+i/4 for i in range(-3,4)],key=score)
    return fine if abs(fine)<=6 and score(fine)>original*1.12 else 0


def flatten_shadows(image):
    # Approximate the paper colour at low resolution, then lift dark paper areas.
    gray = image.convert("L")
    gray.thumbnail((300,300))
    paper = gray.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(5))
    lift = paper.point(lambda x: min(95, max(0,249-x))).resize(image.size,Image.Resampling.BILINEAR)
    return ImageChops.add(image, Image.merge("RGB",(lift,lift,lift)))


def trim(image):
    mask = image.convert("L").point(lambda x: 255 if x<195 else 0)
    bounds = mask.getbbox()
    if not bounds:
        return image
    x,y,r,b = bounds
    margin = max(3,round(.025*max(r-x,b-y)))
    return image.crop((max(0,x-margin),max(0,y-margin),
                       min(image.width,r+margin),min(image.height,b+margin)))


def _dimensions(image,rules,fit):
    w,h = rules.get("width",0),rules.get("height",0)
    if not w and not h:
        return image
    w = w or max(1,round(h*image.width/image.height))
    h = h or max(1,round(w*image.height/image.width))
    if w*h>MAX_PIXELS or max(w,h)>8000:
        raise ValueError("The selected size would exceed 25 MP or 8,000 pixels.")
    if fit=="crop":
        return ImageOps.fit(image,(w,h),method=RESAMPLE)
    return ImageOps.pad(image,(w,h),method=RESAMPLE,color="white")


def edit(image, settings, rules):
    angle = settings.get("rotate",0)
    if angle not in (0,90,180,270):
        raise ValueError("Use quarter turns for rotation.")
    crop = settings.get("crop")
    if crop:
        left,top,right,bottom = crop
        if not (0<=left<right<=1 and 0<=top<bottom<=1):
            raise ValueError("Choose a crop inside the image.")
        image = image.crop((int(left*image.width),int(top*image.height),
                            math.ceil(right*image.width),math.ceil(bottom*image.height)))
    if angle:
        image = image.rotate(-angle, expand=True)
    if settings.get("paper"):
        gray = flatten_shadows(image).convert("L")
        image = gray.point(lambda v: 255 if v >= 180 else max(0,(v-90)*2.83)).convert("RGB")
    if settings.get("shadow"):
        image = flatten_shadows(image)
    if settings.get("deskew"):
        turn = deskew_angle(image)
        if turn:
            image = image.rotate(turn, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")
    if settings.get("trim"):
        image = trim(image)
    for key, enhancer in (("brightness",ImageEnhance.Brightness),("contrast",ImageEnhance.Contrast),
                           ("sharpness",ImageEnhance.Sharpness)):
        value = settings.get(key,100)
        if not isinstance(value,int) or not 0<=value<=250:
            raise ValueError("Check the image adjustments.")
        if value != 100:
            image = enhancer(image).enhance(value/100)
    if settings.get("white"):
        mask = image.convert("L").point(lambda x: max(0,min(255,(x-210)*7)))
        image.paste("white",(0,0,*image.size),mask)
    if settings.get("ink"):
        gray = image.convert("L")
        image = gray.point(lambda x: min(255,max(0,(x-50)*1.55))).convert("RGB")
    if rules["format"] != "pdf":
        image = _dimensions(image,rules,settings.get("fit","pad"))
    if settings.get("transparent"):
        if rules["format"]!="png":
            raise ValueError("Use PNG for a transparent signature.")
        alpha = ImageOps.invert(image.convert("L"))
        image = Image.new("RGBA",image.size,(0,0,0,0))
        image.putalpha(alpha)
    return image


def encode(image, rules):
    fmt = rules["format"]
    cap = rules.get("maxKB",0)*1000
    if fmt=="png":
        b = io.BytesIO()
        image.save(b,"PNG",compress_level=8)
        return b.getvalue()
    def jpg(q):
        out = io.BytesIO()
        image.save(out,"JPEG",quality=q,subsampling=0 if q>=90 else 2, dpi=(300,300))
        return out.getvalue()
    best = jpg(100 if rules.get("minKB") else 95)
    if not cap or len(best)<=cap:
        return best
    low,high=40,99
    while low<=high:
        mid=(low+high)//2
        candidate=jpg(mid)
        if len(candidate)<=cap:
            best=candidate
            low=mid+1
        else:
            high=mid-1
    if len(best)>cap:
        raise ValueError("The image cannot fit at this resolution. Reduce the dimensions or increase the size limit.")
    return best


def _pdf(data, info, settings, rules):
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.lib.utils import ImageReader

    if info["format"]=="pdf":
        check_pdf(data, edit=True)
        if not settings.get("flatten"):
            raise ValueError("Confirm flattening before changing a PDF.")
        if info["pages"]>100:
            raise ValueError("Process up to 100 scanned pages at once.")
    cap = rules.get("maxKB",0)*1000
    for dpi,q in [(210,92),(165,84),(125,72),(96,60)]:
        buf = io.BytesIO()
        canvas = Canvas(buf, pageCompression=1, invariant=1)
        doc = pdfium.PdfDocument(data) if info["format"]=="pdf" else None
        try:
            if doc is not None:
                doc.init_forms()
            total = 0
            for i in range(info["pages"]):
                if doc is None:
                    im = _image(data)[0]
                    w,h = im.width*72/210, im.height*72/210
                    im.thumbnail((max(1,int(w*dpi/72)),max(1,int(h*dpi/72))),RESAMPLE)
                else:
                    page = doc[i]
                    w,h = page.get_size()
                    im = render(page,dpi)
                    page.close()
                im = edit(im,settings,rules)
                if settings.get("rotate",0)%180:
                    w,h = h,w
                jpg = io.BytesIO()
                im.save(jpg,"JPEG",quality=q)
                total += jpg.tell()
                if total>72000000:
                    raise ValueError("Split this scan into smaller groups of pages.")
                canvas.setPageSize((w,h))
                canvas.drawImage(ImageReader(jpg),0,0,w,h,preserveAspectRatio=True,anchor="c")
                canvas.showPage()
            canvas.save()
        finally:
            if doc is not None:
                doc.close()
        if not cap or buf.tell()<=cap:
            return buf.getvalue()
    raise ValueError("The PDF still exceeds the size limit. Split it or choose a larger limit.")


def handle(action, data, settings):
    rules = submissions.PRESETS.get(settings.get("preset")) or submissions.custom(settings.get("rules",{}))
    info = facts(data,rules)
    if action=="readiness":
        return json.dumps(info).encode()
    if info.get("encrypted"):
        raise ValueError("Use the PDF workbench for protected files.")
    if action=="scan-preview":
        if info["format"]=="pdf":
            with pdfium.PdfDocument(data) as doc:
                doc.init_forms()
                image=render(doc[int(settings.get("page",0))],130)
        else:
            image=_image(data)[0]
        image.thumbnail((1200,1200), RESAMPLE)
        out=io.BytesIO()
        image.save(out,"PNG")
        return out.getvalue()
    if rules["format"]=="pdf":
        result=_pdf(data,info,settings,rules)
    else:
        if info["format"]=="pdf":
            raise ValueError("Use Convert to export PDF pages as images first.")
        result=encode(edit(_image(data)[0],settings,rules),rules)
    if len(result)>64000000:
        raise ValueError("The prepared copy exceeds 64 MB.")
    verified=facts(result,rules)
    if verified["pages"]!=info["pages"]:
        raise ValueError("The page count changed. Nothing was exported.")
    if verified["issues"]:
        raise ValueError(". ".join(verified["issues"])+". Adjust the source or output settings.")
    return result
