# DocPack

[![tests](https://github.com/AadityaBudakoti/DocPack/actions/workflows/tests.yml/badge.svg)](https://github.com/AadityaBudakoti/DocPack/actions/workflows/tests.yml) [![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Offline PDF workbench for documents you shouldn't upload.** You can merge, split, reorder, rotate and extract pages from tax filings, bank statements, contracts and ID scans, then make them smaller, strip hidden info and lock them with a password, without anything leaving your computer.

> Originals stay untouched. DocPack checks each copy before saving it.

DocPack is part of the Offline Trust Suite, alongside [CacheFlow](https://github.com/AadityaBudakoti/CacheFlow) (disk cleanup plus Tidy). It runs on Windows first, and Linux and macOS work from the command line. It is open source.

## Install on Windows

Download the latest **DocPack-Setup** installer from [Releases](https://github.com/AadityaBudakoti/DocPack/releases/latest). It is the Complete build, with English and Hindi OCR and the Office rendering runtime. Releases are built by GitHub Actions from this repository. See the [code signing policy](CODE_SIGNING_POLICY.md) for how they are signed. Until signing is approved, Windows SmartScreen may warn you the first time. Choose **More info → Run anyway** only after checking that the file's SHA-256 digest matches the one in `SHA256SUMS.txt` on the release page.

Setup defaults to the current user. You can select another folder or choose all users with administrator permission. Leave **Create a desktop shortcut** checked for a desktop icon. **Open in DocPack** adds a PDF command in Explorer. Windows Settings → Apps → Default apps lets you select DocPack for PDFs.

For portable use, extract a complete ZIP and open **DocPack.exe**. Standard omits the extra Office rendering runtime. Run **DocPack.bat** for console diagnostics. A browser tab connects to the local app. Use the power button to stop it when finished.

Read the [user manual](ui/public/manual.html) offline from Start or the **User manual** link in DocPack. The printable PDF is available separately. Before updating, save any open documents and stop the app. Remove installed copies through Installed apps or **Uninstall DocPack**. Your saved library remains in `%LOCALAPPDATA%\DocPack`. Use an empty folder when moving from a preview installation.

## Quick start (Windows)

1. Install [Python 3.11+](https://www.python.org/downloads/) and tick **Add python.exe to PATH**.
2. Download or clone this repo:
   ```
   git clone https://github.com/AadityaBudakoti/DocPack.git
   ```
3. Double-click **`docpack.bat`**. The first run sets up a private `.venv` and installs the Python dependencies, including the OCR engine, so it needs the internet once. After that it runs fully offline. Your browser then opens the workbench.

Command line (any OS, after `pip install -r requirements.txt`):

```
python -m docpack merge a.pdf scan.jpg b.pdf -o combined.pdf
python -m docpack split report.pdf --ranges "1-3, 8-end" --separate
python -m docpack split book.pdf --bookmarks -d chapters
python -m docpack clean scan.pdf --lock      # asks for the password twice
python -m docpack info statement.pdf
```

See **[GUIDE.md](GUIDE.md)** for the full workflow, what DocPack refuses and why, and how to develop it.

## What it does

- **Make scans searchable.** Select “Make scans searchable” or add `--ocr` to clean, merge or split. English and Hindi recognition runs locally using Tesseract and the bundled [language data](https://github.com/tesseract-ocr/tessdata_fast). Pages with selectable text are skipped. Check names and numbers against the scan before relying on copied text.

- **Merge** PDFs and images (JPEG, PNG, TIFF, BMP, GIF, WebP, and HEIC with `pillow-heif`) into one PDF, in any order.
- **Reorder, rotate, delete and extract** pages on a drag-and-drop page grid, with undo and redo.
- **Split** by page ranges (`1-3, 5, 8-end`), every N pages, one file per page, or one file per top-level bookmark.
- **Find blank pages** (such as scanner back sides) and remove them in one click.
- **Keep what matters:** when you edit a single PDF, forms, links and bookmarks keep working. When you merge files, each source becomes a bookmark with its own bookmarks nested under it, and links are re-pointed.
- **Handle locked PDFs:** you type the password in the app. It stays in memory only and is never saved or logged.
- **Make files smaller, losslessly.** Repeated images and fonts are stored once, and images are re-packed. Phone scans saved in colour that are really grey or black-and-white shrink the most. Nothing is blurred or re-compressed, and if a file can't get smaller you're told it's already compact.
- **Remove hidden info.** Author, software, dates, edit history, comment authors and document IDs are removed, and the title stays. Attachments and scripts can go too.
- **Lock with a password** using AES-256. When a locked file goes in, the copy is locked with the same password unless you change it.
- **Clean up** a single PDF in one click: same pages, smaller, without hidden info, and locked if you choose.

### Fit an upload limit

Choose a preset or enter a custom limit in KB (1 KB = 1,000 bytes). Each output is measured after encryption and OCR. If lossless compression is insufficient, review the first page before saving a flattened JPEG copy. All pages become images and existing text, forms, bookmarks, attachments and links are removed. Enable OCR to add searchable text. If the file is still too large, no oversized copy is saved.

Use `--target-kb 500` on the command line. Add `--allow-lossy` to authorize flattening without a preview.

### Redact a copy

Open one PDF, choose **Clean up → Redact**, and draw over the details you want to remove. Use Find text for a specific phrase or leave the search blank to suggest ID numbers, email addresses and phone numbers on the current page. Review the results yourself. Scans can be misread and a value may appear in several places.

A redacted copy contains flattened images of **all pages**. This removes forms, links, bookmarks, attachments and existing text layers. Turn on Make scans searchable to recognize the remaining text. The original file still contains the sensitive information.

For the CLI, use `python -m docpack clean input.pdf --redactions boxes.json`. For example, `{"0":[[0.1,0.2,0.5,0.3]]}` covers part of the first page. The coordinates are left, top, right and bottom as fractions of the visible page measured from the top left.

## Viewing and converting files

Double-click a thumbnail or focus it and press Enter. Left and Up show the previous page. Right and Down show the next. Press Escape to return to the grid.

Select **Clean up** and then **Save cleaned copy** to apply the selected options. The current page order and rotations are kept.

Open **Convert** in the header to add files or a folder. Choose up to four conversion steps per file. Use **Apply to all** for the same input type, then **Run workflow**. Review results individually or download the batch as a ZIP. Each batch accepts 200 files up to 64 MB each, with a combined output limit of 160 MB.

The same window includes **Mark pages**, **Inspect** and **Compare**. Watermarks are visible labels and offer no redaction. Inspection reports PDF properties without running embedded code. Compare checks page images and selectable text, excluding metadata and attachments. Small changes below the rendering resolution can go undetected.

Open **Saved workflows** to save settings on this computer, including any watermark text. File names, document contents and passwords are excluded. Only presets matching the selected file type and tool appear. Stop prevents further work and discards late results. A worker already processing a document may finish in the background.

### Conversion formats

- PDF to Markdown or text extracts selectable text. PDF to PowerPoint creates one slide image per page.
- Complete includes a local LibreOffice renderer for DOCX, XLSX, PPTX and ODT to PDF. Fonts, bullets, page breaks and print areas may differ. Standard uses reflowed text or tables. PowerPoint to Markdown and text extracts slide text only.
- PDF to DOCX reconstructs editable text and detected tables. PDF to Excel creates a worksheet per ruled table. Markdown with page images includes rendered pages and selectable text in a ZIP. Scans need OCR before extracting text.
- Convert between Markdown, DOCX, EPUB, HTML, ODT, reStructuredText and LaTeX. Document conversions can omit images, links and embedded markup. LaTeX input is parsed without running TeX.
- XLSX, CSV, TSV and flat JSON tables support up to 200,000 cells. Use one visible sheet for data extraction. Replace formulas with values. Spreadsheet-like expressions are escaped in delimited exports.
- Markdown and plain text can become PDFs or PowerPoint files. Use a line containing `---` between slides. PDF rendering supports basic headings and paragraphs with a limited font character set.
- PNG, JPEG, WebP and BMP images can be converted to PNG, JPEG, WebP or PDF.

### Command line

```sh
python -m docpack convert invoice.pdf --to docx
python -m docpack workflow notes --from md --steps docx,pdf --numbers --watermark Draft --recursive -d copies
python -m docpack workflow report.pdf --preset "Review copy" -d copies
python -m docpack inspect original.pdf
python -m docpack compare original.pdf revised.pdf
```

For layout rendering from source, use Node 26 and run `npm ci --ignore-scripts --prefix docpack/office` once. The portable Complete build includes these components. See [workflow design](docs/document-workflows.md) for the failure cases and limits.

## Preparing a submission

Open **Prepare** and add up to 50 files. Select each file to choose its rules. Use **Check originals** to see which files already fit. With **Custom**, a blank limit means unrestricted. Sizes use 1,000 bytes per KB.

For photos and signatures, drag on the original to crop. Fit adds white margins. Fill crops the edges. Transparent ink converts dark marks to black with a transparent background and requires PNG. Check that faint strokes are still visible.

For scans, try straightening text, trimming margins or reducing shadows. PDF edits apply to every page and require **Allow flattening**. Flattening replaces the pages with images and removes searchable text, links, forms and attachments. Keep the original and review every page. Signed and protected PDFs cannot be flattened here.

Choose **Prepare copy** or **Prepare all**. Compare the result with the original before downloading. The ZIP contains only successful copies, grouped by type. Check the count before submitting. Originals are never uploaded. Built-in presets live in [`docpack/presets.json`](docpack/presets.json). Each one links to its official source and shows when its rules were checked. Presets for closed application windows are listed under *Past application windows* with a warning. Verify current requirements, framing and legibility yourself.

Double-click a page to view it. Use arrow keys, page number, zoom and drag, or Ctrl+F to find pages with matching text. Run OCR first on image-only documents. **Find duplicates** compares rendered pages. Review each pair before deleting anything.

```sh
python -m docpack presets
python -m docpack check certificate.pdf --format pdf --max-kb 500
python -m docpack prepare scan.pdf --format pdf --flatten --deskew --shadow
```

## Editing a copy

Choose **Edit PDF** or search for a tool on the home screen. Open an unsigned, unprotected PDF. Select Text and click where the line should start, or drag to draw a mark. To place a signature, select Image, choose a PNG or JPEG, and drag a rectangle. A signature image has no cryptographic signing function.

Undo and Redo cover marks and new bookmarks. Closing the dialog keeps the draft for this tab. Closing the file or reloading the tab discards unsaved changes. Use **Save and resume** to keep a copy on this computer. Headers and footers appear on export. Use {page} and {pages} for numbering.

**Download edited PDF** creates a copy. The original page content remains in the PDF. Added marks, including typed notes, are stored as a transparent image on each edited page. For sensitive information, use the separate **Redact** tool instead. Select a redaction box and use arrow keys to reposition it, Shift with the arrows to resize it, or Delete to remove it. Always inspect the final file.

## Forms, text and cropping

Open **Edit PDF**, choose an unsigned, unprotected PDF up to 64 MB and expand **Forms, text and crop**.

- Use **Read form fields**, edit the supported values and select **Apply fields**. Review the completed PDF in the recipient's viewer. Static forms, XFA, password fields, rich text, multiselect fields and calculated fields may need another workflow. DocPack does not run form scripts.
- **Replace matches** changes exact, case-sensitive text in individual PDF text runs using supported standard fonts. Use single-line ASCII text. Embedded fonts, split words, scans and custom encodings can be skipped. Wider replacements are rejected. Shorter replacements can change spacing. This is unsuitable for removing confidential information.
- Adjust the four crop sliders to preview the visible area. Choose the current page or all pages. Cropping leaves the hidden content in the file.
- **Rebuild PDF structure** rewrites a readable PDF and checks its syntax. It cannot recreate missing data. Keep the original until you have checked all pages.

Use **Undo PDF edit** before adding markup to step back through recent revisions. **Edit marks** moves, resizes, recolours or removes marks created in DocPack. Saved sessions preserve editable marks. An exported PDF contains a rendered layer.

## Local copies and recovery

Recent files and recovery start disabled. Enabling recent files stores full copies of PDFs opened in that editor tab. Enabling automatic recovery for a file saves a snapshot after a short pause following an edit. Apply form changes before saving. Recovery covers the editor, excluding undo history and unfinished interactions. Use **Save session** for an explicit snapshot.

Close the current editor file to see saved sessions, recent files and recovery snapshots. Use the adjacent delete button to remove an entry. **Save and resume** also stores reusable signatures and templates. A template includes annotations, images, bookmarks, headers and footers. Apply it to a clean document with matching page dimensions. The source PDF is excluded from templates.

The library holds up to 100 entries of 96 MB each in the local DocPack data folder under `editor`. Copies are unencrypted. Delete sensitive drafts, signatures and recent files after use. Redacting an exported copy leaves earlier snapshots unchanged.

## Visual review

When size targeting requires flattening, compare the first page at a shared zoom level and scroll both copies together. For a separate revision, use **Convert → Compare**. Select **View changes** for a modified page to see the original and revision with pixel differences marked. Changes in page geometry may highlight most of the page.

**Prepare → Remove paper background** works best on dark writing on light paper. It converts to grayscale and can lose faint text or coloured stamps. Compare the result to the original. In **Clean up → Redact**, use **Find sensitive details** to suggest possible ID numbers, contact details and other matching text. OCR can miss details or flag unrelated numbers. Review every page before sharing.

## Why you can trust the output

1. **Originals are never modified.** DocPack opens them read-only and writes results under new names. It never overwrites an existing file.
2. **Ordinary exports are checked pixel for pixel.** Rebuilt copies are checked against the sanitized page images. Before a result gets its real name, PDFium (Chrome's PDF engine) renders each page and compares it with the same page of the source. Image pages are checked byte for byte (JPEG) or pixel for pixel (everything else). If one pixel differs, the file is deleted and nothing is saved.
3. **Nothing half-written is left behind.** Results are built as a hidden temp file in the destination folder, flushed to disk, checked, and then renamed in one step.
4. **Smaller, stripped and locked files are checked too.** A locked output must refuse to open without its password and must be AES-256. Hidden info you asked to remove must really be gone. Pages are still compared pixel for pixel.
5. **Bad files can't take the app down.** Each PDF is parsed in a separate worker process with a time limit.
6. **Your files stay on your computer.** The UI is served from `127.0.0.1` behind a per-session token. DocPack makes no network calls.

## What it can't do (yet)

- **Sign documents digitally.** You can place a signature image, but it isn't a cryptographic signature. Changing an already signed PDF breaks its signature, so signed PDFs are skipped unless you choose *Include anyway*.
- **Edit text freely.** Text replacement only covers exact single runs of plain ASCII text in standard fonts, and replacements must fit the space. Custom fonts, scanned words and text split across runs are skipped. DocPack is not a full word processor for PDFs.
- **Handle every form.** Standard AcroForm fields can be filled. XFA forms, form scripts, calculated fields and some specialised controls are not supported, and XFA forms and PDF portfolios can't be merged.
- **Enforce print or copy restrictions.** Most PDF readers ignore them, so DocPack doesn't pretend they protect anything.
- **Recognise languages other than English and Hindi** when making scans searchable.

## Project layout

```
docpack/            Python engine and local server
  session.py        sources, plans, export jobs, safe promotion
  assemble.py       builds output PDFs (edit-in-place or merge)
  guard.py          structure and pixel-exact page checks
  optimize.py       lossless size reduction
  scrub.py          hidden-info removal and the leftover check
  finish.py         compress, remove hidden info, AES-256 lock
  ocr.py            English and Hindi text layers (Tesseract)
  visual.py         image-only rebuilds for redaction and size limits
  editor.py         marks, headers, footers and bookmarks in Edit PDF
  revise.py         form filling, simple text replacement, crop, repair
  library.py        opt-in sessions, recovery snapshots and signatures
  scans.py          Prepare: crop, clean and encode photos, signatures and scans
  submissions.py    upload rules, built-in presets from presets.json
  convert.py        local conversions (routes in formats.py, tables.py, office_render.py)
  render.py         thumbnails and blank-page scores
  workflows.py      multi-step conversions and saved workflows
  inspect.py        read-only preflight report
  page_tools.py     page search and duplicate detection
  workers.py        isolated worker processes with time limits
  server.py         127.0.0.1 API with token, Host/Origin checks and CSP
  windows_setup.py  per-user install and PDF handler registration
  static/           built UI (committed so docpack.bat needs no Node)
  tessdata/         bundled English and Hindi OCR data
  office/           optional LibreOffice WebAssembly renderer (Node)
ui/                 React 19 + Vite source, vendored AadityaBudakoti/react components
packaging/          Windows launcher, Inno Setup script and smoke test
scripts/            Windows packaging
tests/              engine, server, worker and release tests (generated corpus)
docs/               design records: design.md (Phase 1), phase-2.md, document-workflows.md, release-1.0.md
```

## Developing and releasing

See **[GUIDE.md](GUIDE.md#developing)** for tests and the UI build, and **[packaging/README.md](packaging/README.md)** for Windows releases and signing.

## Code signing policy

Windows releases follow the [code signing policy](CODE_SIGNING_POLICY.md). Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## License

MIT
