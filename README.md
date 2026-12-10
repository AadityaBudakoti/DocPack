# DocPack

**Offline PDF workbench for documents you shouldn't upload.** You can merge, split, reorder, rotate and extract pages from tax filings, bank statements, contracts and ID scans without anything leaving your computer.

> Every page you put in comes out intact, or nothing is written.

DocPack is part of the Offline Trust Suite, alongside [CacheFlow](https://github.com/AadityaBudakoti/CacheFlow) (disk cleanup plus Tidy). It runs on Windows first, and Linux and macOS work from the command line. It is open source.

## What it does (Phase 1)

- **Merge** PDFs and images (JPEG, PNG, TIFF, BMP, GIF, WebP, and HEIC with `pillow-heif`) into one PDF, in any order.
- **Reorder, rotate, delete and extract** pages on a drag-and-drop page grid, with undo and redo.
- **Split** by page ranges (`1-3, 5, 8-end`), every N pages, one file per page, or one file per top-level bookmark.
- **Find blank pages** (such as scanner back sides) and remove them in one click.
- **Keep what matters:** when you edit a single PDF, forms, links and bookmarks keep working. When you merge files, each source becomes a bookmark with its own bookmarks nested under it, and links are re-pointed.
- **Handle locked PDFs:** you type the password in the app. It stays in memory only and is never saved or logged.

## Why you can trust the output

1. **Originals are never modified.** DocPack opens them read-only and writes results under new names. It never overwrites an existing file.
2. **Every output page is checked pixel for pixel.** Before a result gets its real name, PDFium (Chrome's PDF engine) renders each page and compares it with the same page of the source. Image pages are checked byte for byte (JPEG) or pixel for pixel (everything else). If one pixel differs, the file is deleted and nothing is saved.
3. **Nothing half-written is left behind.** Results are built as a hidden temp file in the destination folder, flushed to disk, checked, and then renamed in one step.
4. **Bad files can't take the app down.** Each PDF is parsed in a separate worker process with a time limit.
5. **Your files stay on your computer.** The UI is served from `127.0.0.1` behind a per-session token. DocPack makes no network calls.

## Quick start (Windows)

1. Install [Python 3.11+](https://www.python.org/downloads/) and tick **Add python.exe to PATH**.
2. Download or clone this repo:
   ```
   git clone https://github.com/AadityaBudakoti/DocPack.git
   ```
3. Double-click **`docpack.bat`**. The first run sets up a private `.venv` and installs three packages (pikepdf, pypdfium2 and Pillow), so it needs the internet once. After that it runs fully offline. Your browser then opens the workbench.

Command line (any OS, after `pip install -r requirements.txt`):

```
python -m docpack merge a.pdf scan.jpg b.pdf -o combined.pdf
python -m docpack split report.pdf --ranges "1-3, 8-end" --separate
python -m docpack split book.pdf --bookmarks -d chapters
python -m docpack info statement.pdf
```

See **[GUIDE.md](GUIDE.md)** for the full workflow, what DocPack refuses and why, and how to develop it.

## What it can't do (yet)

- Compress, scrub metadata or password-protect output (Phase 2). Output from a locked file is **not** locked, and the app tells you.
- OCR scanned pages (Phase 3).
- Edit text, fill forms or sign documents. DocPack is a page tool, not an editor.
- Merge XFA forms or PDF portfolios. These are refused with an explanation.
- Keep a digital signature valid after changing the file. That is impossible by design, so signed PDFs are skipped unless you choose *Include anyway*.

## Project layout

```
docpack/          Python engine + local server (pikepdf, pypdfium2, Pillow)
  assemble.py     builds output PDFs (edit-in-place or merge strategy)
  guard.py        structure + pixel-exact page checks
  session.py      sources, plans, export jobs, safe promotion
  server.py       127.0.0.1 API with token, Host/Origin checks and CSP
  static/         built UI (committed so docpack.bat needs no Node)
ui/               React 19 + Vite source, vendored AadityaBudakoti/react components
tests/            engine, server and worker-isolation tests (generated corpus)
docs/design.md    Phase 1 design decisions
```

## License

MIT
