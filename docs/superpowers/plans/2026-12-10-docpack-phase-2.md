# DocPack Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add lossless compression, hidden-info removal and AES-256 locking to every DocPack export, plus a one-click Clean up mode, all covered by the existing pixel-exact check.

**Architecture:** Phase 1's `assemble.build` keeps writing the page-assembled PDF to a temp "raw" file. A new worker step `finish.finish(raw, out, opts)` reopens it, dedupes streams, re-encodes images, removes hidden info, and saves with compression and encryption to the real temp file. `guard` learns to open the output with a password and to verify removal and encryption. `session._run` chains build → finish → checks → promote, with one retry without re-encoding and an "already compact" fallback.

**Tech Stack:** Python 3.11+, pikepdf 10.x, pypdfium2, Pillow; React 19 + Vite UI with the vendored AadityaBudakoti/react components.

**Spec:** `docs/phase-2.md` (approved 2026-12-10)

## Global Constraints

- Lossless only: no JPEG/DCT re-encoding, no JBIG2, no lossy step anywhere.
- Eligible images for re-encoding: Flate or unfiltered, `/BitsPerComponent 8`, `/ColorSpace` DeviceRGB, DeviceGray or ICCBased; no `/Decode`, no `/ImageMask`, not Indexed. Skip images over 60 MP (`MAX_REENCODE_PIXELS = 60_000_000`).
- RGB→DeviceGray only for DeviceRGB (never ICCBased). Gray→1-bit only when every pixel is 0 or 255. SMasks get predictor re-encoding only.
- Re-encode with PNG predictor 15, Flate level 9. Keep the new stream only if it's strictly smaller.
- Hidden info: `/Info` keeps only `/Title`. Remove every `/Metadata`, `/PieceInfo`, `/Thumb`, plus `/T` and `/M` on non-Widget annotations. Fresh random `/ID`. DocPack writes no Producer.
- Attachments removed only when asked (default off). Scripts and automatic actions removed by default when present.
- Encryption: `pikepdf.Encryption(user=pw, owner=pw, R=6, aes=True, metadata=True)`, all permissions allowed.
- Passwords never appear in `Job.public()`, `Session.state()`, logs, URLs or exception text.
- Clean up output name: `{stem}_clean.pdf`.
- Finish timeout: `120 + 0.5 * pages` seconds.
- No password-carrying CLI flag. Use `--lock` with getpass, or the `DOCPACK_OUT_PASSWORD` environment variable.

## Review Focus

1. Locked sources with **different** passwords and "same password" re-lock → a clear error before anything is built; nothing written (Task 4).
2. **Non-ASCII passwords** (Hindi, emoji) must lock and then open in both pikepdf and PDFium (Task 3).
3. **Form field names survive** hidden-info removal: widget `/T` kept, widget count unchanged (Task 2).
4. A file made only of JPEGs comes out **no bigger**, with "already compact" (Task 4).
5. A **gray-looking RGB image with an SMask**: the mask is untouched and the page still passes the pixel check (Task 1).

---

### Task 1: Lossless optimizer (dedupe + image re-encoding)

**Files:**
- Create: `docpack/optimize.py`
- Modify: `docpack/images.py` (`_pixels_digest`: normalize `"1"`/`"L"` to `"RGB"` before hashing; leave other modes unchanged), `docpack/config.py` (add `MAX_REENCODE_PIXELS = 60_000_000`)
- Test: `tests/test_phase2.py` (new), `tests/corpus.py` (new builders below)

**Interfaces:**
- Produces:
  - `dedupe_streams(pdf: pikepdf.Pdf) -> int` returns the number of duplicate streams redirected. It hashes `(raw bytes, dict minus /Length)` for Image, Font-file and Form XObject streams, and rewrites references in every page's `/Resources` (recursively into Form XObjects and fonts).
  - `reencode_images(pdf: pikepdf.Pdf, max_pixels: int = MAX_REENCODE_PIXELS) -> dict` returns `{"reencoded": int, "gray": int, "bilevel": int, "skipped_large": int, "bytes_saved": int}`.
- Corpus builders: `gray_rgb_scan(path, pages=2)` (DeviceRGB Flate pages where R=G=B, with text-like noise), `bilevel_rgb_scan(path)` (only 0/255), `jpeg_only(path)`, `repeated_logo(path, copies=3)` (three single-page PDFs embedding the same image), `gray_rgb_with_smask(path)`.

- [ ] **Step 1: Write failing tests** in `tests/test_phase2.py::OptimizeTests`
  - `test_gray_rgb_becomes_gray`: after `reencode_images`, the image's `/ColorSpace == /DeviceGray`, `stats["gray"] == 1`, and the PDFium render of page 1 is byte-equal before and after.
  - `test_bilevel_becomes_1bit`: `/BitsPerComponent == 1`, render byte-equal.
  - `test_jpeg_untouched`: raw bytes of the DCT stream unchanged, `stats["reencoded"] == 0`.
  - `test_icc_keeps_colorspace`: ICCBased RGB keeps `/ColorSpace[0] == /ICCBased`.
  - `test_smask_not_colour_reduced`: SMask stays `/DeviceGray` 8 bpc, pixels equal; render equal.
  - `test_dedupe_merged_logo`: merging `repeated_logo` ×3, then `dedupe_streams` returns 2, and the saved file has one image object.
  - `test_digest_normalizes_gray`: `_pixels_digest` of an RGB image with R=G=B equals that of its `"L"` conversion.
- [ ] **Step 2: Run** `python -m unittest tests.test_phase2 -v`. Expected: FAIL (`ModuleNotFoundError: docpack.optimize`).
- [ ] **Step 3: Implement `docpack/optimize.py`.** Use `pikepdf.PdfImage(obj).as_pil_image()` to decode. Write back with `obj.write(zlib.compress(png_filtered, 9), filter=Name.FlateDecode, decode_parms=Dictionary(Predictor=15, Colors=c, BitsPerComponent=b, Columns=w))`. Build PNG-filtered rows by encoding a PNG with Pillow (`optimize=True`, `compress_level=9`) and taking the concatenated IDAT payload, which already is zlib(predictor rows).
- [ ] **Step 4: Run tests.** Expected: PASS. Also run the full suite; Phase 1 tests still pass.
- [ ] **Step 5: Commit** `feat: lossless optimizer (stream dedupe, image re-encode)`.

### Task 2: Hidden-info removal

**Files:**
- Create: `docpack/scrub.py`
- Test: `tests/test_phase2.py::ScrubTests`; corpus `metadata_heavy(path)` (Info with Author/Creator/Producer/dates/custom, XMP on root and on a page, `/PieceInfo`, page `/Thumb`, a Text annotation with `/T "Aaditya"` and `/M`, a form field named `"name"`, an attachment, document JavaScript and an `/OpenAction` JavaScript)

**Interfaces:**
- Produces:
  - `scrub(pdf, *, info: bool, attachments: bool, scripts: bool) -> list[str]` returns user-facing notes (e.g. "Removed author, software and dates.", "Removed 1 attachment.", "Removed scripts; form totals may no longer calculate.").
  - `leftovers(pdf, *, info: bool, attachments: bool, scripts: bool) -> list[str]` returns problems; empty when clean.
  - `SCRIPT_KEYS = ("/OpenAction", "/AA", "/JS", "/JavaScript")`: `/OpenAction` is removed only when it is a JavaScript action.

- [ ] **Step 1: Failing tests:**
  - `test_info_keeps_title_only`: `set(pdf.docinfo.keys()) == {"/Title"}`; `"/Metadata" not in pdf.Root`; no object anywhere has `/Metadata`, `/PieceInfo` or `/Thumb`.
  - `test_annotation_author_removed_field_name_kept`: Text annot has no `/T`/`/M`; the widget still has `/T == "name"`; `count_widgets` unchanged.
  - `test_attachments_only_when_asked`: `attachments=False` keeps `pdf.attachments` length 1; `True` empties it.
  - `test_scripts_removed`: no `/JavaScript` in Names, no JS `/OpenAction`, no `/AA`; a GoTo `/OpenAction` survives.
  - `test_leftovers_detects`: `leftovers` on the untouched corpus returns ≥1 problem per enabled category; on the scrubbed one returns `[]`.
- [ ] **Step 2: Run.** Expected: FAIL (import).
- [ ] **Step 3: Implement** by walking `pdf.objects` once for `/Metadata`, `/PieceInfo` and `/Thumb`, and using `pdf.Root.Names` for EmbeddedFiles and JavaScript.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: hidden-info removal with leftover check`.

### Task 3: Finish step, encryption and guard support

**Files:**
- Create: `docpack/finish.py`
- Modify: `docpack/guard.py` (`structure_check(out_path, plan, password=None)`, `check_pages(out_path, plan, sources, start, end, password=None)`), `docpack/assemble.py` (no save-option changes; `build` stays as is)
- Test: `tests/test_phase2.py::FinishTests`

**Interfaces:**
- Consumes: Task 1 `dedupe_streams` and `reencode_images`; Task 2 `scrub` and `leftovers`.
- Produces:
  - `finish(raw_path: str, out_path: str, opts: dict) -> dict`, where opts is `{"compress": bool, "reencode": bool, "info": bool, "attachments": bool, "scripts": bool, "password": str|None}`. It returns `{"bytes": int, "notes": list[str], "encrypted": bool, "scrub": {"info": bool, "attachments": bool, "scripts": bool}, "stats": dict}`.
  - Save call: `compress_streams=True`, `recompress_flate=compress`, `stream_decode_level=StreamDecodeLevel.generalized if compress else None`, `object_stream_mode=generate`, `deterministic_id=False`, `encryption=Encryption(...)|False`. With `info=True`, set `pdf.trailer.ID` to two fresh `secrets.token_bytes(16)` strings before saving.
  - Guard changes: `structure_check` opens with `password`. When `plan["finish"]["encrypted"]`, it asserts that opening **without** a password raises `pikepdf.PasswordError`, and that `pdf.encryption.R == 6` and `pdf.encryption.stream_method == EncryptionMethod.aes`. It also appends `leftovers(...)` for the enabled scrub categories. `check_pages` passes `password` to `pdfium.PdfDocument` and `pikepdf.open` for the output.
- [ ] **Step 1: Failing tests:**
  - `test_finish_compress_check_passes`: `gray_rgb_scan` → build → finish(compress, reencode, info). Output smaller than raw; `structure_check == []`; `check_pages` over all pages `== []`.
  - `test_lock_aes256`: finish with `password="test-pw"`. `pikepdf.open` without a password raises `PasswordError`; with it, `encryption.R == 6`; guard checks pass with the password.
  - `test_lock_unicode_password`: `password="पासवर्ड🔒"` opens in pikepdf and in `pdfium.PdfDocument(..., password=...)`; `check_pages == []`.
  - `test_guard_catches_leftover`: finish with `info=False`, then call `structure_check` with a plan claiming `scrub.info=True` → problems mention hidden info.
  - `test_guard_wrong_lock`: a plan claiming encryption on an unencrypted output → problem.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `finish.py` and the guard changes.
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: finish step with AES-256 lock; guard verifies lock and removal`.

### Task 4: Session pipeline, Clean up mode and password groups

**Files:**
- Modify: `docpack/session.py`
- Test: `tests/test_phase2.py::SessionPhase2Tests` (reuse `_InlinePool` from `tests/test_engine.py`)

**Interfaces:**
- Consumes: `finish.finish`, guard signatures from Task 3.
- Produces:
  - Export spec `options`: `{"compress": bool=True, "scrub": {"info": bool=True, "attachments": bool=False, "scripts": bool=True}, "lock": None | {"password": str} | {"same": True}}`.
  - `Session.resolve_lock(pages, lock) -> str | None` raises `ExportError("The locked files use different passwords. Type the password to use.")` when `same` and the locked sources differ, and `ExportError("No locked file to copy a password from. Type one.")` when none is locked.
  - `Source.public()` adds `"pw_group": int | None`. Equal non-empty passwords share a number, assigned in order of first unlock; it's `None` for sources with no open password.
  - `plan_outputs` accepts `mode == "clean"`. It requires exactly one PDF source with every page present in order with rotate 0, or it raises `ExportError("Clean up works on one PDF with its pages unchanged. Use Merge to save your changes.")`. The output name is `{stem}_clean.pdf`. With every option off, it raises `ExportError("Turn on at least one option to clean up.")`.
  - `_run` per output: build to `temp_path` (raw) → `finish` to a second `temp_path` (timeout `120 + 0.5*len(pages)`) → when `compress` is on and the result isn't smaller than raw, re-finish with `compress=False, reencode=False` and add the note "Already compact — size unchanged." → checks with the password → if the pixel or structure check fails and `reencode` was on, retry finish once with `reencode=False` and add the note "Some images couldn't be re-packed safely, so they were left as they were." → promote. Both temps are always discarded. The result adds `bytes_before` (source size for clean, raw size otherwise) and `locked: bool`.
  - Remove the Phase 1 note "output is not password-protected" when a lock is applied; keep it when the lock is off and a source was locked.
  - When `scrub.info` is on and a source has the `pdfa` flag, add the note "{name} was PDF/A; removing hidden info means the copy is no longer PDF/A." (Test: `test_pdfa_note` builds a PDF with `pdfaid` XMP and checks the note.)
- [ ] **Step 1: Failing tests:**
  - `test_clean_mode_name_and_guards`: clean on an untouched PDF gives `doc_clean.pdf`, status done, `bytes < bytes_before` for `gray_rgb_scan`; clean after a rotate raises the exact message above.
  - `test_relock_same_password`: unlock the encrypted corpus file with `"pw"`, export with `lock={"same": True}`; the output opens only with `"pw"`.
  - `test_relock_different_passwords_refused`: two locked sources with different passwords plus `same` → `ExportError` with the exact text; no `.dp-` files in the folder.
  - `test_jpeg_only_already_compact`: result `bytes <= bytes_before`, and the notes include "Already compact".
  - `test_reencode_fallback`: monkeypatch `guard.check_pages` to fail on the first call only → status done, and the notes include the "re-packed safely" text.
  - `test_password_never_exposed`: `json.dumps(session.state())` and `json.dumps(job.public())` contain neither the lock password nor the source password.
  - `test_pw_group`: two sources unlocked with the same password share `pw_group`; a third with another password gets a different one.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: export pipeline with finish step, clean mode, re-lock`.

### Task 5: Server and CLI

**Files:**
- Modify: `docpack/server.py` (`/api/export` passes `options` through; `/api/plan` accepts `mode: "clean"`), `docpack/__main__.py`
- Test: `tests/test_server.py` (add `test_clean_and_lock_flow`), `tests/test_phase2.py::CliTests`

**Interfaces:**
- Consumes: Task 4's options schema.
- Produces CLI:
  - `docpack clean FILE [-o OUT]`
  - `merge`/`split`/`clean` all take `--no-compress --keep-info --remove-attachments --keep-scripts --lock`
  - `--lock` reads `DOCPACK_OUT_PASSWORD`, else calls `getpass` twice, and exits with code 2 and "Passwords don't match." on a mismatch
- [ ] **Step 1: Failing tests:**
  - Server: upload `gray_rgb_scan`, then POST `/api/export` with `mode:"clean"` and `lock:{"password":"x1"}` → job done, and the file opens only with `"x1"`. The `/api/state` response body doesn't contain `"x1"`.
  - CLI: `main(["clean", f, "-o", out])` returns 0 and the output is smaller. With `DOCPACK_OUT_PASSWORD=pw`, `main(["merge", a, b, "-o", out, "--lock"])` gives an encrypted output. Patching `getpass` with mismatched values returns 2.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: clean command, export options in API and CLI`.

### Task 6: UI — "Before saving" options, Clean up mode, size results

**Files:**
- Modify: `ui/src/types.ts` (`ExportOptions`, `Source.pw_group`, `JobResult.bytes_before`/`locked`), `ui/src/store.tsx` (`options` state, defaults per the spec, `buildSpec` includes them; reset the lock fields when sources change), `ui/src/components/Export.tsx`, `ui/src/docpack.css`, `ui/src/preview/mockApi.ts`
- Create: `ui/src/components/Options.tsx`

**Interfaces:**
- Consumes: the API options schema from Task 4 and `Source.pw_group`.
- Produces: `<OptionsPanel />` rendered under the mode controls for Merge, Split and Clean up.
  - "Make smaller" Switch (on), with the description "Lossless — every page is still checked pixel for pixel."
  - "Remove hidden info" Switch (on), with a Tooltip listing what goes. Sub-checkboxes "Attachments" (off) and "Scripts" (on) appear only when a source in the grid has the `attachments` or `active_content` flag.
  - "Lock with password" Switch. It's pre-ticked when any grid source has `pw_group != null`. If every locked source shares one group, show "Same password as {name}" with a "Use a different password" link; otherwise show two `.dp-input` password fields with show/hide, a mismatch error, and an "under 8 characters" warning. Export is disabled while the fields mismatch.
  - SegmentedControl gains "Clean up". It's disabled with a Tooltip ("Works on one PDF with its pages unchanged") unless the store's pages equal the single PDF source's pages in order with rotate 0.
  - Result rows show `"{before} → {after} ({pct}% smaller)"`, or "already compact", plus a lock icon when `locked`.
- [ ] **Step 1: Update the mock API** so the preview exercises all of it (one locked source with `pw_group: 0`, one with attachments).
- [ ] **Step 2: Implement** the components and store changes.
- [ ] **Step 3: Run** `cd ui && npm run build && npm run preview:file`. Expected: tsc clean and both builds succeed.
- [ ] **Step 4: Walk through the preview with Playwright.** Toggle every option, switch to Clean up, type mismatched passwords (export disabled), export, and see the size line. Expected: no console errors. Screenshot to review.
- [ ] **Step 5: Real e2e:** run the server against `gray_rgb_scan` plus the encrypted corpus file, Clean up with re-lock → output opens only with the password and is smaller.
- [ ] **Step 6: Commit** `feat(ui): before-saving options, clean up mode, size results` (including the rebuilt `docpack/static`).

### Task 7: Docs, CI and PR

**Files:**
- Modify: `README.md` (feature list, "can't do" list no longer claims no encryption), `GUIDE.md` (options section, special-PDF table rows for locked/PDF-A/scripts/attachments, CLI flags), `docs/phase-2.md` (status: built)

- [ ] **Step 1: Update the docs** to match the shipped behavior and wording.
- [ ] **Step 2: Run** `python -m unittest discover -s tests -t .` and `cd ui && npm run build`. Then `git status` must show no diff in `docpack/static`.
- [ ] **Step 3: Commit and push** `phase-2`, open a PR to `main`, and wait for CI to pass on Windows 3.11–3.13, Linux and UI.
