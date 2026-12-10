# DocPack guide

## The workflow

1. **Add files.** Drop PDFs or images onto the window, or click **Add files…** to use the Windows file picker. Each file gets a coloured dot, and its pages appear in the grid in that colour.
2. **Check the flags.** A file row may show badges: *Locked* (needs a password), *Signed*, *Form*, *Repaired* (the file was damaged and qpdf fixed it while reading), *Mixed sizes*, and so on. Hover over a badge for details. Blocking problems such as XFA forms or portfolios are explained in place.
3. **Arrange pages.**
   - Drag cards to reorder them. **Alt + ←/→** moves the selected pages.
   - **R** or **Shift+R** rotates. **Delete** removes. **Ctrl+A** selects all. **Ctrl+Z** and **Ctrl+Y** undo and redo.
   - Pages that look blank get a marker. Use **Remove blank pages** to drop them all at once.
4. **Export.**
   - **Merge** saves everything in the grid as one PDF (`<name>_merged_<date>.pdf`).
   - **Split** works on the first file and offers four options. *Ranges* takes something like `1-3, 5, 8-end` and validates it as you type. *Every N pages*, *One per page* and *By bookmark* are the other three.
   - Choose the output folder. It defaults to the folder of the first file, or to Downloads for files you dropped in. You see the file names before anything is written.
5. **Verify.** The progress dialog shows every page being checked. When it finishes, each result has a **Show** button that opens it in Explorer.

If a check fails, the dialog says which page and why, and **no file is saved**.

## What happens to special PDFs

| You add… | DocPack does… |
| --- | --- |
| A password-protected PDF | Asks for the password inline and keeps it in memory only. **The output is not password-protected** in Phase 1, and the result tells you. |
| A PDF whose owner forbids page assembly | Asks for the owner password. Without it, the file can't be used. |
| A digitally signed PDF | Skips it by default. *Include anyway* keeps the visible signature but removes the cryptographic signature, because any change breaks it. |
| A PDF with form fields (edit or split of one file) | Keeps the fields working. |
| Several PDFs with form fields (merge) | Flattens the fields into the page so names can't collide, and tells you. |
| XFA forms or PDF portfolios | Refuses them with an explanation. They can't be merged safely. |
| A damaged PDF | Opens it with qpdf's repair, marks it *Repaired*, and still checks every page. |
| JPEG images | Embeds them byte for byte (no re-compression). EXIF rotation is applied as page rotation. |
| PNG, TIFF and other images | Stores them losslessly. Transparency and matching colour profiles are kept. |

Accessibility tags and page labels (i, ii, 1, 2…) are dropped when pages are reordered or removed, because they would point to the wrong pages. The result lists everything that was dropped.

## Limits

- Up to 5,000 pages per file.
- Up to 180 megapixels per image.
- A worker that takes longer than 120 s on one file is stopped.
- Export needs about 2.5× the expected output size free in the destination folder.

These are set in `docpack/config.py`.

## Privacy and security

- The server listens on `127.0.0.1` only. Every API call needs a random token that is generated per session and written into the page. Requests with a foreign `Host` or `Origin` are refused, and a strict Content-Security-Policy blocks remote scripts.
- Dropped files are copied into a private scratch folder (`%LOCALAPPDATA%\DocPack\session`), because browsers don't reveal file paths. The folder is wiped when DocPack starts and when it exits. Files added with **Add files…** are read in place.
- Passwords are never written to disk or logs.
- Only one DocPack runs at a time. Starting it again opens the running one.

## Command line

```
python -m docpack                      # open the workbench (default)
python -m docpack ui --no-browser --port 8765
python -m docpack merge a.pdf b.png -o out.pdf [--password PW] [--include-signed]
python -m docpack split in.pdf --ranges "1-3,5" [--separate] [-d DIR]
python -m docpack split in.pdf --every 10
python -m docpack split in.pdf --single
python -m docpack split in.pdf --bookmarks
python -m docpack info in.pdf
```

The CLI uses the same engine and the same checks as the app. Exit code 0 means every output was verified.

## Developing

Python engine:

```
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements.txt
python -m unittest discover -s tests -t . -v
```

The tests build their own corpus (forms, signed, encrypted, damaged and image files), so no fixtures are committed.

UI (Node 22):

```
cd ui
npm ci
npm run dev        # Vite dev server against the mock API
npm run build      # production build -> docpack/static (commit it)
npm run preview:file  # single-file preview with the mock API -> ui/dist-preview
```

The React components are vendored from [AadityaBudakoti/react](https://github.com/AadityaBudakoti/react) into `ui/vendor/lib`. Run `node scripts/sync-lib.mjs <path-to-react-repo>` to update them.

CI runs the tests on Windows with Python 3.11, 3.12 and 3.13, and on Linux. It also rebuilds the UI and fails if `docpack/static` doesn't match the source.
