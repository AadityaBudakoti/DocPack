# DocPack 1.0: design record

Date: 2026-12-16 · Status: built and released in the 1.0 series. This record was written after the build, from the code, the manual and the commit history. Correct anything that doesn't match what was intended.

Phase 1 ([design.md](design.md)) made DocPack a verified page tool. Phase 2 ([phase-2.md](phase-2.md)) added the finishing step: smaller, without hidden info, locked. 1.0 widens DocPack into four tools, the **workbench**, **Edit PDF**, **Prepare** and **Convert**, and turns it into an installable Windows app. Conversion decisions are covered in [document-workflows.md](document-workflows.md).

## The rule every feature keeps

Originals are opened read-only and never overwritten. Untrusted files are parsed in worker processes with time limits. Nothing goes over the network. Where a feature can't keep the pixel-exact promise (redaction, flattening to fit a size limit, image-only cleanup in Prepare), it says so before saving, asks for approval and verifies what it can instead.

## Searchable scans (OCR)

| Decision | Choice |
| --- | --- |
| Engine | Tesseract through `tesserocr`, with the `tessdata_fast` English and Hindi models bundled in `docpack/tessdata`, so OCR works offline from the first run |
| Output | An invisible text layer in Tesseract's glyphless font, added over the unchanged page image. The pixel check still applies |
| Scope | Pages that already have selectable text are skipped. Rendering is capped (about 300 dpi, 16 megapixels, 10,000 px per side) to bound memory |
| Where it runs | Inside the export worker, as an option on clean, merge and split (`--ocr`) |
| Trust | Recognised text can be wrong. The manual asks users to check names and numbers against the image |

## Redaction

| Decision | Choice |
| --- | --- |
| Method | Build a **new, image-only PDF** (`visual.py`). Every page is rendered, the boxes are painted in, and no object from the input PDF crosses into the output |
| Consequence | Text layers, forms, links, bookmarks and attachments are removed from every page, not just the redacted ones. Users can turn on OCR to make the result searchable again |
| Suggestions | Local search for a phrase, or detection of ID numbers, email addresses and phone numbers on the current page. Suggestions only: the user reviews and places every box |
| Verification | The rebuilt file must contain exactly one image per page and no forms, names or outlines, and each image must hash to what was rendered |
| Coordinates | Fractions of the visible page from the top left, so rotation and crop boxes don't shift boxes |

Painting over text, cropping or replacing words in Edit PDF is not redaction, and the manual says so.

## Fitting an upload limit

1. Lossless compression first (Phase 2). Size is measured after encryption and OCR.
2. If the file is still over the limit, DocPack offers a **flattened JPEG copy**. It works down a fixed ladder from 200 dpi / quality 90 to 72 dpi / quality 40 and stops at the first rung that fits.
3. The user approves a preview of the first page before anything is saved. The command line needs `--allow-lossy`.
4. If the lowest rung still doesn't fit, no oversized copy is saved.

## Edit PDF

| Decision | Choice |
| --- | --- |
| Marks | Text, highlights, arrows, drawings and signature images are drawn as a transparent rendered layer on each edited page. **Source pages are not rasterised**, so the original content stays intact and selectable |
| Forms and text | `revise.py` makes conservative edits only: fills standard AcroForm fields, replaces an exact single run of plain ASCII text in a standard font when the new text fits, crops in visible coordinates (rotation-aware) and rebuilds damaged structure. Anything outside that is refused rather than approximated |
| Not supported | Digital signing, XFA, form scripts and calculated fields |
| Size | One unsigned, unprotected PDF up to 64 MB |

## Saved sessions and recovery

| Decision | Choice |
| --- | --- |
| Default | Off. Recent files and automatic recovery are opt-in per file |
| Storage | `%LOCALAPPDATA%\DocPack\editor`, **unencrypted**, up to 100 entries of up to 96 MB each. Uninstalling keeps it |
| Naming | Stored blobs are keyed by random identifiers, not file names, so names can't cause path traversal |
| Recovery | A snapshot of the editor copy after a short pause. It excludes unfinished strokes, pending form entries, undo history and the main page grid |

## Prepare (portal submissions)

| Decision | Choice |
| --- | --- |
| Isolation | Image and scan processing (`scans.py`) runs in a worker with no filesystem access. Results come back as bytes and are downloaded by the browser |
| Rules | Format, pixel size, aspect ratio and decimal-KB limits. Built-in presets live in `docpack/presets.json`. Each has an official source link, a `checked` date and an `until` date. Closed application windows are listed separately with a warning. Users can save their own presets |
| PDFs | Cleaning a PDF applies to every page and needs **Allow flattening**. Signed and protected PDFs are excluded |
| Batch | Up to 50 files of up to 64 MB each. The ZIP contains only successful copies |

## Convert, Inspect and Compare

See [document-workflows.md](document-workflows.md) for the failure cases. Main choices:

- One conversion registry for the UI and the command line. A job has up to four steps, and a batch holds up to 200 files of 64 MB each, with 160 MB of combined output.
- Office rendering uses LibreOffice compiled to WebAssembly in a private Node process. It ships only in the **Complete** edition. A stalled render is retried once in a fresh process. **Standard** falls back to reflowed text and tables.
- Inspect is read-only and never runs embedded code. Compare renders both files at a fixed resolution and compares pixels and selectable text. It ignores metadata and attachments, and differences below the render resolution can be missed.

## Viewer, search and duplicates

The viewer finds pages with matching selectable text. Duplicate detection compares rendered pages across the current grid order, including repeated pages. Both are **suggestions**: the manual warns that forms can look identical and still hold different values.

## Windows packaging

| Decision | Choice |
| --- | --- |
| Installer | Inno Setup, per-user by default, with all-users available as an administrator option. Optional desktop shortcut and *Open in DocPack* Explorer command. DocPack is registered as a PDF handler but never takes over the default |
| Versions | Each version installs into `versions\<version>` beside the others, so an upgrade doesn't overwrite files a running workbench is using. The server lock file is per version |
| Editions | Complete (OCR and Office runtime) and Standard (no Office runtime), as installer or portable ZIP |
| Launcher | A small C# `DocPack.exe` that checks the install is complete, then starts the bundled Python and the browser UI |
| Version number | Written once in `docpack/__init__.py`. The packaging script stamps it into the launcher, the ZIP name and the installer |
| Signing | Not signed yet. Optional signing hooks are in the packaging script and installer. See [packaging/README.md](../packaging/README.md#signing) |
| Checks | `--self-test` in every build, and a smoke installer that installs, checks shortcuts and uninstalls in a temporary folder |
