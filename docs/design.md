# DocPack — Phase 1 design

Date: 2026-12-09 · Status: building (approved in chat by Aaditya: separate app, separate repo, Windows first)

## Why

DocPack is the PDF tool of the Offline Trust Suite (DocPack · MediaShrink · CleanDesk/Tidy).
It is for documents people won't upload to web PDF tools — tax filings, statements, contracts,
IDs, college paperwork. Promise: **every page you put in comes out intact, or nothing is written.**
Open source and portfolio-grade, like CacheFlow.

## Phase 1 scope

Merge PDFs and images, reorder / rotate / delete / extract pages, split (ranges, every N pages,
by bookmark, one file per page), blank-page detection — all lossless, all verified.
Later phases: lossless compression + metadata scrub + AES-256 (2), OCR (3), lossy image
compression (4).

## Decisions from the conversation

| Decision | Choice |
| --- | --- |
| Shape | Separate app and repo (not a CacheFlow tab), same design language |
| Platform | Windows first |
| UI | `AadityaBudakoti/react` vendored, like CacheFlow |
| Phase 1 | Merge / split / reorder / rotate / extract + per-page integrity check |

## Calls made during the build (correct if wrong)

- **Stack:** Python 3.11+, `pikepdf` (qpdf) for page assembly, `pypdfium2` (PDFium, Chrome's
  renderer) for thumbnails and checks, Pillow for images. A local server on `127.0.0.1` with a
  per-session token, same as CacheFlow. `docpack.bat` creates a private `.venv` on first run and
  installs those three packages; after that it works fully offline.
- **Every untrusted file is parsed in a separate worker process** with a time limit. A malformed
  PDF that crashes or hangs the parser kills a worker, not the app. (Network-blocking the worker
  with Windows Job Objects/AppContainer is not in Phase 1.)
- **Originals are never written.** Inputs are opened read-only; outputs get new names and are
  promoted with a no-overwrite rename from a hidden `.dp-<job>.part` in the destination folder.
- **The integrity check, before any output is named:**
  1. qpdf reopens it with zero syntax errors; page count equals the plan.
  2. Every page is rendered by PDFium and compared **pixel for pixel** with the same source page
     at the same rotation. Any difference fails the file.
  3. Image pages: the embedded image is compared with the original (byte-identical for JPEGs,
     pixel-identical for everything else).
  4. Form-field and link counts match what the plan expects.
  Failing → the temp file is deleted, nothing is saved, the reason is shown.
- **Sources are re-checked** (size, modified time, file id) when export starts and again just
  before the output is named. A file that changed meanwhile fails that export.
- **Forms:** kept working when they come from one source file; when two or more sources have
  form fields, they are flattened (made part of the page) so names can't collide — the user is
  told. XFA forms can't be merged and are refused with an explanation.
- **Signed PDFs:** flagged on arrival. Default is *Skip*. *Include anyway* keeps the visible
  signature but removes the digital signature, and the result says so.
- **Encrypted PDFs:** password asked inline, held in memory only, never logged. Files whose
  owner forbids page assembly need the owner password. Phase 1 output is not encrypted
  (that's Phase 2) — the UI says so when a locked file is included.
- **Bookmarks:** merging adds one bookmark per source file with its original bookmarks nested
  under it; bookmarks to removed pages are dropped. **Links** to included pages are re-pointed,
  links to removed pages are removed, web links stay.
- **Dropped with a notice:** accessibility tags of merged files, page labels (i, ii, 1, 2),
  PDF/A claims on modified files.
- **Images:** JPEGs are embedded byte-for-byte (no recompression), others losslessly; EXIF
  rotation honoured; ICC profiles kept; alpha kept as a soft mask. Default page: A4 with the
  image fitted (Letter or the image's own size as options). HEIC needs `pillow-heif`; without it
  HEIC files are refused with a clear message.
- **Limits:** pages ≤ 5,000 per file, images ≤ 180 megapixels, export renders capped by a pixel
  budget — beyond that the item fails as "exceeds safe limits".
- **Thumbnails stay in memory** (bounded cache), never on disk.

## What Phase 1 cannot do

Edit text, redact, compress, OCR, encrypt output, convert to PDF/A, keep digital signatures
valid, merge XFA forms, keep accessibility tags across a merge.
