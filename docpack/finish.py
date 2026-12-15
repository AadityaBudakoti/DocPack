"""Phase 2 finishing step, run in a worker after the pages are assembled:
dedupe + lossless image re-encoding, hidden-info removal, then a compressed (and optionally
AES-256 locked) save. The guard then checks the result against the original sources."""

from __future__ import annotations

import io
import os
import secrets
from typing import Any

import pikepdf
from pikepdf import Array, Encryption, ObjectStreamMode, StreamDecodeLevel, String

from docpack.fsutil import long_path
from docpack.optimize import dedupe_streams, reencode_images
from docpack.scrub import scrub

DEFAULTS = {"compress": True, "reencode": True, "info": True, "attachments": False, "scripts": True, "password": None}


def finish(raw_path: str, out_path: str, opts: dict[str, Any]) -> dict[str, Any]:
    o = {**DEFAULTS, **opts}
    notes: list[str] = []
    stats: dict[str, Any] = {"deduped": 0}
    with pikepdf.open(long_path(raw_path)) as pdf:
        if o.get("ocr"):
            from docpack.ocr import add_text
            stats.update(add_text(pdf, long_path(raw_path)))
            notes.append(f"Added searchable text to {stats['recognized']} page(s).")
            if stats["empty"]:
                notes.append(f"No text detected on {stats['empty']} page(s).")
        if o["compress"]:
            stats["deduped"] = dedupe_streams(pdf)
            if o["reencode"]:
                stats.update(reencode_images(pdf))
        if o["info"] or o["attachments"] or o["scripts"]:
            notes += scrub(pdf, info=o["info"], attachments=o["attachments"], scripts=o["scripts"])
        if o["info"]:
            pdf.trailer.ID = Array([String(secrets.token_bytes(16)), String(secrets.token_bytes(16))])
        pw = o["password"] or None
        save_opts: dict[str, Any] = dict(
            compress_streams=True,
            recompress_flate=bool(o["compress"]),
            stream_decode_level=StreamDecodeLevel.generalized if o["compress"] else None,
            object_stream_mode=ObjectStreamMode.generate,
            deterministic_id=False,
        )
        if not pw:
            pdf.save(long_path(out_path), encryption=False, **save_opts)
        else:
            # qpdf can't recompress and encrypt in one pass: compress in memory, then lock.
            staged = io.BytesIO()
            pdf.save(staged, encryption=False, **save_opts)
    if pw:
        staged.seek(0)
        with pikepdf.open(staged) as again:
            again.save(
                long_path(out_path),
                encryption=Encryption(user=pw, owner=pw, R=6, aes=True, metadata=True),
                object_stream_mode=ObjectStreamMode.generate,
                deterministic_id=False,
            )
    if stats.get("skipped_large"):
        notes.append(f"{stats['skipped_large']} very large image(s) were left as they were.")
    return {
        "bytes": os.path.getsize(long_path(out_path)),
        "notes": notes,
        "encrypted": bool(o["password"]),
        "scrub": {"info": bool(o["info"]), "attachments": bool(o["attachments"]), "scripts": bool(o["scripts"])},
        "stats": stats,
    }
