# Conversion, workflows and PDF tools

## Decisions before implementation

Use a single conversion registry for the command line and interface. A job is a finite list of compatible conversions followed by optional PDF operations. Inspection and comparison are read-only. The PDF workbench remains responsible for redaction, password handling and verified lossless editing.

| Case | Required behavior |
| --- | --- |
| Duplicate basenames, reserved names, nested folders, existing files | Keep paths relative. Reject traversal. Allocate unique names without replacing files. |
| Mixed formats, bad input, an unsupported route | Report failures per file and retain successful results. Never infer that changing a suffix converts a file. |
| Cancellation or interrupted download | Stop scheduling work. Discard late results. Keep the originals and let the user download completed results. |
| Password, digital signature, attachment, active content | Inspect without running embedded code. Refuse unsafe changes. Never store passwords, source paths or document text in workflow presets. |
| Crop boxes, rotations, different paper sizes | Position overlays in visible coordinates and verify the finished page count. Compare pages at a fixed render resolution and flag geometry differences. |
| Blank pages, scans and hidden OCR | Distinguish a missing text layer from an empty conversion. Do not silently drop blank pages from reports. |
| Office ZIPs, embedded resources, malformed XML, scripts | Bound expanded sizes. Ignore executable content. Avoid evaluating formulas, fetching remote resources or opening external programs from document content. |
| Spreadsheet edge cases | Keep leading zeros in text cells. Require an unambiguous table for JSON. Protect formula-like strings when exporting to spreadsheets. Explain worksheet and formula limitations. |
| Reflow, fonts, slide images, tables | Describe fidelity before export. Never present extracted text as an exact rendering. Keep preview content inert. |
| Long workflows and large inputs | Bound input, intermediate sizes and stage count. Use worker timeouts. Process files sequentially and report individual failures. |
| Changed settings, restart, multiple tabs | Scope results to their batch. Save only reusable settings explicitly selected by the user. Validate settings again on load. |

## Acceptance checks

Exercise a multi-step conversion, a mixed batch with one corrupt file, duplicate output names, conversion cancellation, a saved workflow after restarting, rotated pages, signed and locked inputs, an inserted page, changed text and a visually identical pair. Check the existing merge, split, OCR and redaction tests after integration.
