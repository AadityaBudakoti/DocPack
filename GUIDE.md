# DocPack guide

For step-by-step workflows and setup instructions, open **User manual** in DocPack.

## The workflow

1. **Add files.** Drop PDFs or images onto the window, or click **Add files…** to use the Windows file picker. Each file gets a coloured dot, and its pages appear in the grid in that colour.
2. **Check the flags.** A file row may show badges: *Locked* (needs a password), *Signed*, *Form*, *Repaired* (the file was damaged and qpdf fixed it while reading), *Mixed sizes*, and so on. Hover over a badge for details. Blocking problems such as XFA forms or portfolios are explained in place.
3. **Arrange pages.**
   - Drag cards to reorder them. **Alt + ←/→** moves the selected pages.
   - **R** or **Shift+R** rotates. **Delete** removes. **Ctrl+A** selects all. **Ctrl+Z** and **Ctrl+Y** undo and redo.
   - Pages that look blank get a marker. Use **Remove blank pages** to drop them all at once.
4. **Export.**
   - **Merge** (merge) saves everything in the grid as one PDF (`<name>_merged_<date>.pdf`).
   - **Split** works on the first file and offers four options. *Ranges* takes something like `1-3, 5, 8-end` and validates it as you type. *Every N pages*, *One per page* and *By bookmark* are the other three.
   - **Clean up** works when the grid holds one PDF with its pages unchanged. It saves `<name>_clean.pdf` with the same pages, keeping forms, links, bookmarks, tags and page labels.
   - Set the **Before saving** options (see below).
   - Choose the output folder. It defaults to the folder of the first file, or to Downloads for files you dropped in. You see the file names before anything is written.
5. **Verify.** The progress dialog shows every page being checked. When it finishes, each result has a **Show** button that opens it in Explorer.

If a check fails, the dialog says which page and why, and **no file is saved**.

## Before saving

These options apply to every export: One PDF, Several PDFs and Clean up.

| Option | Default | What it does |
| --- | --- | --- |
| **Make smaller** | On | Stores identical images, fonts and graphics once. Re-packs images losslessly: colour images whose pixels are all grey become greyscale, and pure black-and-white becomes 1-bit. Nothing is blurred and JPEG photos are left exactly as they are. If the result isn't smaller, you see "already compact". If an image can't be re-packed safely, it's left as it was and the result says so. |
| **Remove hidden info** | On | Removes author, creator software, producer, dates, custom fields, XMP history, app-private data, page thumbnails, and comment authors and dates. Gives the file a fresh random ID. **The title stays.** Form field names are kept, because forms need them. |
| ↳ Remove attached files | Off | Shown only when a file has attachments. |
| ↳ Remove scripts | On | Shown only when a file has scripts or automatic actions. Form fields may stop calculating totals. |
| **Lock with password** | On when a locked file is in the grid | AES-256 (PDF 2.0). With one locked file, or several sharing a password, the copy uses the same password unless you click *Use a different password*. Otherwise you type a new one twice. Under 8 characters gets a warning. There's no way to recover a forgotten password. |

The size before and after is shown for every result. For Clean up, "before" is the original file. For merge and split, it's what the file would have been without these options.

## What happens to special PDFs

| You add… | DocPack does… |
| --- | --- |
| A password-protected PDF | Asks for the password inline and keeps it in memory only. *Lock with password* is ticked with the same password, so the copy stays protected. |
| A PDF whose owner forbids page assembly | Asks for the owner password. Without it, the file can't be used. |
| A digitally signed PDF | Skips it by default. *Include anyway* keeps the visible signature but removes the cryptographic signature, because any change breaks it. |
| A PDF with form fields (edit or split of one file) | Keeps the fields working. |
| Several PDFs with form fields (merge) | Flattens the fields into the page so names can't collide, and tells you. |
| XFA forms or PDF portfolios | Refuses them with an explanation. They can't be merged safely. |
| A damaged PDF | Opens it with qpdf's repair, marks it *Repaired*, and still checks every page. |
| A PDF/A (archive) file | With *Remove hidden info* on, the copy is no longer PDF/A, because PDF/A requires XMP metadata. You're warned before and after. |
| JPEG images | Embeds them byte for byte (no re-compression). EXIF rotation is applied as page rotation. |
| PNG, TIFF and other images | Stores them losslessly. Transparency and matching colour profiles are kept. |

Accessibility tags and page labels (i, ii, 1, 2…) are dropped when pages are reordered or removed, because they would point to the wrong pages. The result lists everything that was dropped.

## Limits

- Up to 5,000 pages per file.
- Up to 180 megapixels per image.
- A worker that takes longer than 120 s on one file is stopped. The finishing step gets 120 s plus 0.5 s per page.
- Images over 60 megapixels aren't re-packed. They're kept as they are, with a note.
- Export needs about 2.5× the expected output size free in the destination folder.

These are set in `docpack/config.py`.

## Privacy and security

- The server listens on `127.0.0.1` only. Every API call needs a random token that is generated per session and written into the page. Requests with a foreign `Host` or `Origin` are refused, and a strict Content-Security-Policy blocks remote scripts.
- Dropped files are copied into a private scratch folder (`%LOCALAPPDATA%\DocPack\session`), because browsers don't reveal file paths. The folder is wiped when DocPack starts and when it exits. Files added with **Add files…** are read in place.
- Passwords are never written to disk or logs, and the app never sends them back to the page. Files that share a password show a group number instead. A locked save is compressed in memory and then encrypted, so no unlocked copy touches the disk.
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
python -m docpack clean in.pdf [-o out.pdf]
python -m docpack info in.pdf
```

`merge`, `split` and `clean` also take:

| Flag | Meaning |
| --- | --- |
| `--no-compress` | don't make the file smaller |
| `--keep-info` | keep hidden info |
| `--remove-attachments` | remove attached files |
| `--keep-scripts` | keep scripts and automatic actions |
| `--lock` | lock the output with AES-256: reads `DOCPACK_OUT_PASSWORD`, or asks twice (exit code 2 if they don't match) |

There is deliberately no flag that takes the password itself, because it would end up in your shell history.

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

## Releasing

The version lives only in `docpack/__init__.py`. `pyproject.toml`, the Windows launcher, the installer and the ZIP names all read it, and `tests/test_version.py` fails if it's typed anywhere else. To release:

1. Change `__version__`, run the tests and merge to `main`.
2. Tag the commit `v<version>` and push the tag. The release workflow builds both editions, signs them through SignPath once that's set up, and creates a draft release. See [packaging/README.md](packaging/README.md).
3. Approve the two signing requests in SignPath, attach the printed manual, check the draft and publish it.

Built-in submission presets live in `docpack/presets.json`. Add a new entry for each new exam or recruitment cycle, with a stable link to the official source, the date you checked it (`checked`) and the date the application window closes (`until`). Older entries move to *Past application windows* by themselves.

