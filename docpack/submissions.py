"""Upload specifications. Sizes use decimal KB. The annual rules are kept offline."""
import json
import os
import secrets
import threading
from docpack.config import data_dir

GATE = "https://gate2026.iitg.ac.in/photograph-and-signature.html"
IBPS = "https://ibpsreg.ibps.in/bpcllmsmay26/uploads/loadpdf.php?file=k7m5p+fQ15eqys7fzdbY18rfnJt9sc%2FKYaao1bWrpok%3D&t=1LHArOLA2di0yczXwNDa083LmNWypw%3D%3D#page=1"
PRESETS = {
    "GATE 2026 · Photograph": dict(kind="photo", format="jpg", width=400, height=520,
        minKB=5, maxKB=600, minWidth=200, minHeight=260, maxWidth=530, maxHeight=690,
        minRatio=.66, maxRatio=.89, url=GATE, note="Use a white background. Check that your face covers 60–70% of the image."),
    "GATE 2026 · Signature": dict(kind="signature", format="jpg", width=480, height=150,
        minKB=3, maxKB=300, minWidth=250, minHeight=80, maxWidth=580, maxHeight=180,
        minRatio=2.75, maxRatio=3.75, url=GATE, note="Use black or dark blue ink. The signature should fill 70–80% of the area."),
    "BPCL May 2026 · Photograph": dict(kind="photo",format="jpg",width=200,height=230,
        minKB=20,maxKB=50,preferred=True,url=IBPS,note="200 × 230 px is preferred. Check the background and any separate live photo requirement."),
    "BPCL May 2026 · Signature": dict(kind="signature",format="jpg",width=140,height=60,
        minKB=10,maxKB=20,preferred=True,url=IBPS,note="140 × 60 px is preferred. Sign in black ink on white paper."),
    "BPCL May 2026 · Certificates": dict(kind="document",format="pdf",maxKB=500,url=IBPS,
        note="Keep education and experience certificates in separate PDFs."),
}
_LOCK = threading.Lock()


def custom(opts):
    fmt = opts.get("format")
    kind = opts.get("kind")
    if fmt not in ("jpg","png","pdf") or kind not in ("document","photo","signature"):
        raise ValueError("Choose a format and document type.")
    result = dict(format=fmt, kind=kind)
    for name, limit in (("width",8000),("height",8000),("maxPages",1000),("minKB",64000),("maxKB",64000)):
        value = opts.get(name,0)
        if type(value) is not int or not 0 <= value <= limit:
            raise ValueError(f"{name} must be a whole number from 0 to {limit}.")
        result[name] = value
    if result["width"]*result["height"] > 25000000:
        raise ValueError("Use an output of 25 megapixels or less.")
    if result["maxKB"] and result["minKB"] > result["maxKB"]:
        raise ValueError("Minimum size must be at or below maximum size.")
    return result


def catalog(body):
    with _LOCK:
        path = data_dir()/"upload-presets.json"
        stored = json.loads(path.read_text(encoding="utf8")) if path.exists() else {}
        saved = {k:custom(v) for k,v in stored.items()}
        op = body.get("action","list")
        if op != "list":
            name = str(body.get("name","")).strip()
            if not name or name in PRESETS or name in ("Custom","__proto__","constructor") or len(name)>60:
                raise ValueError("Use a different preset name.")
            if op == "save":
                if name in saved or len(saved) >= 50:
                    raise ValueError("Use a unique name or remove an unused preset.")
                saved[name] = custom(body["rules"])
            elif op == "remove":
                saved.pop(name,None)
            else:
                raise ValueError("Unknown preset action.")
            tmp = path.with_suffix("."+secrets.token_hex(6)+".tmp")
            try:
                tmp.write_text(json.dumps(saved),encoding="utf8")
                os.replace(tmp,path)
            finally:
                tmp.unlink(missing_ok=True)
        return dict(presets=PRESETS, saved=saved)


def issues(info, rules):
    problems = []
    if info["format"] != rules["format"]:
        problems.append("Requires " + rules["format"].upper())
    if info.get("encrypted"):
        problems.append("Password protection detected")
    if rules.get("maxPages") and info["pages"] > rules["maxPages"]:
        problems.append(f"Limit of {rules['maxPages']} pages")
    if info["bytes"] < rules.get("minKB",0)*1000:
        problems.append(f"Below {rules['minKB']} KB")
    if rules.get("maxKB") and info["bytes"] > rules["maxKB"]*1000:
        problems.append(f"Over {rules['maxKB']} KB")
    if info.get("width") and rules["format"] != "pdf":
        w,h = info["width"],info["height"]
        if rules.get("minRatio"):
            if not (rules["minWidth"]<=w<=rules["maxWidth"] and rules["minHeight"]<=h<=rules["maxHeight"]):
                problems.append("Outside the permitted dimensions")
            if not rules["minRatio"] <= w/h <= rules["maxRatio"]:
                problems.append("Aspect ratio outside the permitted range")
        elif not rules.get("preferred"):
            for k in ("width","height"):
                if rules.get(k) and info[k] != rules[k]:
                    problems.append(f"Required {k} is {rules[k]} px")
    return problems
