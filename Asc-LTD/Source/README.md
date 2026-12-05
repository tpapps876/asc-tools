# Load Takedown: source

The built tool is `../LoadTakedown.html`: a single offline file that needs no install. This folder is only needed to change it.

## Layout
- `app/src/` holds the app source.
  - `engine.js` does the calculation and the audit rules R01 to R22.
  - `legacy.js` imports the old sheet and the new spreadsheet.
  - `dxf.js` reads DXF plans, detects members and reads plan labels.
  - `xlsx.js` generates the spreadsheet.
  - `reactions.js` imports RAM / Tekla reactions and runs the re-import compare.
  - `rev.js` handles revisions: the frozen copy at each issue and the differences between any two.
  - `app.js` is the UI.
  - `index.html` and `style.css` are the page shell.
- `app/build.py` inlines the source and libraries into `LoadTakedown.html`.
- `app/mk_outputs.js` regenerates the blank spreadsheet and the Block A files. `app/mk_ram.js` regenerates the sample RAM / Tekla files.
- `app/tests/` holds the engine, spreadsheet and round-trip tests, plus the Playwright UI tests (`ui_test*.js`).
- `libs/` holds the exact library versions used: ExcelJS 4.4.0, dxf-parser 1.1.2 and pdf.js 3.11.174.

## Rebuild
1. `cd app && npm install` installs exceljs and dxf-parser.
2. `mkdir -p ../libs/pdfjs && tar -xzf ../libs/pdfjs-dist-3.11.174.tgz -C ../libs/pdfjs`
3. `python3 build.py` writes `../../LoadTakedown.html` (or pass an output path).

All numbers (load factors, densities, defaults, audit thresholds) come from the repo's `data/` folder through `shared/data.js`; see the root README. The older `tests/test_*.js` scripts are one-off checks with paths from the original build machine; the repo-level checks are `tools/baseline.js` and CI.

---
Load Takedown v1.0. © 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
