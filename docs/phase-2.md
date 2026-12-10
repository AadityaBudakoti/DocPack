# DocPack — Phase 2 design: compress, remove hidden info, lock

Date: 2026-12-10 · Status: built (approved by Aaditya 2026-12-10)

## Why

People send DocPack's output on: to banks, colleges, employers and government portals. Those places cap upload sizes, the files carry hidden details about who made them and with what software, and they're often sensitive enough to need a password. Phase 1 left all three to other tools. Phase 2 makes DocPack the last step before sending, with the same promise as before: **nothing is lost, and every page is proven identical before the file is saved.**

## Decisions from the conversation

| Decision | Choice |
| --- | --- |
| Placement | Options on every export (merge, split), plus a one-click **Clean up** mode for a single PDF with no page changes |
| Locked input | The output is offered a re-lock with AES-256 using the same password, ticked by default. You can untick it or change the password |
| Hidden info | Removed by default. The document title is kept |
| Compression | **B**: structural repacking plus lossless image re-encoding. No JBIG2 and nothing lossy |

## Approaches considered (compression)

- **A. Structure only.** Object streams, maximum Flate, unused objects dropped, identical images and fonts stored once. Safe and fast, but it does nothing for scans.
- **B. A plus lossless image re-encoding (chosen).** Adds PNG predictors and colour-reduction that keeps every pixel identical. This is where scans shrink, and the pixel-exact check proves it.
- **C. B plus JBIG2.** Rejected. The encoder is a native dependency, and the lossy mode is the digit-swapping failure that no trust tool should risk.

## What gets built

### 1. Compression (toggle "Make smaller", on by default)

Structural changes, applied when saving:
- object streams (`ObjectStreamMode.generate`), all streams recompressed at Flate level 9 (`recompress_flate`)
- unused resources removed from every page (`remove_unreferenced_resources`)
- **identical images, fonts and form XObjects stored once.** These are found by hashing each stream's raw bytes together with its dictionary, and every reference is pointed at one copy. This saves a lot when merging scans that repeat a logo or font.

Lossless image re-encoding, done for each image and kept only if it comes out smaller:
- **Eligible:** Flate or uncompressed images with 8 bits per channel in DeviceRGB or DeviceGray. Images with `/Decode`, image masks or Indexed colour are left alone, as are DCT (JPEG), JPX, JBIG2 and CCITT images, which are already compressed in their own way.
- **RGB where every pixel has R = G = B** becomes DeviceGray (a third of the data).
- **Gray where every pixel is 0 or 255** becomes 1-bit (an eighth of the data).
- Each image is re-encoded with the PNG "optimum" predictor at Flate level 9.
- ICC-based colour spaces keep their colour space and only get the predictor. Swapping an ICC profile for a device colour space could shift colours by one level, and the check would reject it anyway.
- Soft masks (transparency) are re-encoded the same way but never colour-reduced.

If the result isn't smaller than the input, DocPack keeps its normal Phase 1 output and says "already compact". The result dialog shows before and after sizes.

### 2. Remove hidden info (toggle, on by default)

Removed:
- every `/Info` entry except `/Title`: Author, Creator, Producer, Subject, Keywords, creation and modification dates, and custom keys
- the XMP metadata stream on the document and on every page, image and object that carries one
- `/PieceInfo` (private data from editing apps such as Illustrator and Word plug-ins)
- embedded page thumbnails (`/Thumb`)
- author names (`/T`) and modification dates (`/M`) on comments and markup annotations. Form fields keep their `/T` because there it is the field's name
- the document `/ID` is replaced with a fresh random one, so the output can't be matched to its source by ID

Shown only when the file has them, each with its own toggle:
- **Attachments** (embedded files): off by default, because they may be the point of the document
- **Scripts and automatic actions** (JavaScript, open actions, `/AA`): on by default, with a note that form fields may stop calculating totals

DocPack itself writes no Producer string.

Checked after saving: the output is reopened and the check asserts that `/Info` holds at most `/Title`, that there's no XMP, `/PieceInfo` or `/Thumb` anywhere, and that removed attachments and scripts are really gone. If any remain, the file fails.

PDF/A files are flagged as losing PDF/A conformance, because PDF/A requires XMP.

### 3. Lock with a password (toggle)

- AES-256 (PDF 2.0, R=6) via `pikepdf.Encryption`, with metadata encrypted too.
- **Pre-ticked** when any source had an open password. If all locked sources share one password, it's pre-filled (it is already held in memory from unlocking). If they differ, the box is ticked but you have to choose one.
- You type the password twice, with show/hide. Under 8 characters gets a warning but isn't blocked.
- **No permission restrictions** (no-print, no-copy) in Phase 2. Most readers ignore them and they protect nothing, so offering them would overstate the protection. The owner password is set equal to the open password.
- Checked after saving: the output must **fail** to open without the password, must open with it, must report AES-256, and then goes through the same pixel-exact page check (PDFium renders with the password).
- Passwords stay in memory only and never appear in logs, URLs or job state sent to the UI.

### 4. "Clean up" mode

A third export mode next to Merge and Split. It's available when the grid holds exactly one PDF with its pages unchanged (same order, rotation and count). It uses the edit-in-place strategy, so forms, links, bookmarks, tags and page labels all survive. The output is named `{stem}_clean.pdf`. If you've changed pages, the mode explains that Merge does the same job with your changes.

### 5. Shared options panel

Merge, Split and Clean up all show the same "Before saving" box: **Make smaller · Remove hidden info (+ attachments / scripts when present) · Lock with password**. The settings apply to every output of that export.

### 6. CLI

`merge`, `split` and a new `clean` command take `--no-compress`, `--keep-info`, `--remove-attachments`, `--keep-scripts` and `--lock`. `--lock` asks for the password twice with `getpass`. There's no `--password-out` flag, because a password on the command line ends up in shell history. `DOCPACK_OUT_PASSWORD` is accepted for scripts.

## Order of work in the export pipeline

build pages (Phase 1) → dedupe and re-encode images → remove hidden info → save to temp with compression and encryption → fsync → structure and scrub check → pixel-exact page check (with password) → re-check sources → rename into place.

If image re-encoding fails the pixel check, DocPack retries once without it (approach A) and notes this, so a quirk in one image can't block an export.

## Limits

The worker timeout grows with the job: 120 s plus 0.5 s for each image page being re-encoded. Re-encoding skips any image over 60 MP and notes it.

## Not in Phase 2

- permission restrictions, certificate encryption and digital signing
- lossy compression or JPEG re-encoding (Phase 4), OCR (Phase 3)
- linearization ("fast web view"): it doesn't matter for files sent as attachments

## Calls made during the build (correct if wrong)

- Compression is **on by default**. It's lossless and verified, so there's no reason to opt in.
- The owner password equals the open password, with no restrictions (see above).
- Attachments are kept and scripts removed by default when present.
- Clean-up output is named `{stem}_clean.pdf`.
- The design lives in `docs/phase-2.md`, next to the Phase 1 note.
