# asc-tools

Ascenditur engineering tools. Freelance work, kept separate from TPS code.

| Tool | What | Built file |
|---|---|---|
| `Asc-LTD` | Load Takedown (columns and walls, EC0/EC1) | `Asc-LTD/LoadTakedown.html` |
| `Asc-TRUSS` | ASC-Truss: 2D truss analysis and EN 1993 / BS 5950 / BS 449 checks | `Asc-TRUSS/ASC-Truss.html` |
| `Asc-TEDDS` | Runs ASC-TEDDS job files through Tekla Tedds | `Run TEDDS.exe` (built from `runner/`) |

## Layout
- `data/`: every number the tools use, in one place (rule 1). Read only through `shared/data.js`.
  - `codes/` code values (EN 1990/1992/1993 UK NA, EN 1090-2, BS 5950, BS 449)
  - `materials/` steel and concrete
  - `sections/` UK steel section tables
  - `standards/` Ascenditur house standards (contingency, deflection limits, audit thresholds)
  - `defaults/` generic starting values per tool. `null` means a project input: it shows **CHECK** until entered.
- `shared/data.js`: the single loader. Override order: code < materials < standards < defaults < project inputs.
- `shared/build_data.py`: inlines `data/` into each built page, so the apps and the engines read the same data.
- `tools/baseline.js` + `tools/compare.js`: results snapshot and before/after compare (rule 9).
- `tools/check_literals.js`: CI guard. Fails on a banned value in code or on any new numeric literal (rule 10).
- `shared/model.js` + `data/schemas/`: the typed project model. Every project enters a tool through `LTD.loadProject` / `TR.loadProject`; files that do not fit are refused with reasons (rules 12, 13).
- `data/contracts/tedds-job.v1.json`: the versioned contract between ASC-TEDDS.html and the runner, checked by `runner/tedds_job.py` before anything runs (rule 18).
- `tools/check_layers.js`: CI guard for data > model > analysis > checks > outputs > apps with no loops (rule 15).

## Test and build
```
cd Asc-LTD/Source/app && npm install --no-save ../libs/exceljs-4.4.0.tgz ../libs/dxf-parser-1.1.2.tgz
cd Asc-TRUSS/Source/app && npm install --no-save ../libs/exceljs-4.4.0.tgz
node tests/test_data.js
node Asc-TRUSS/Source/app/tests/test_all.js
node tools/check_literals.js
node tools/check_layers.js
node tests/test_data.js && node tests/test_engines.js && python tests/test_tedds_job.py
python Asc-LTD/Source/app/build.py      # writes Asc-LTD/LoadTakedown.html
python Asc-TRUSS/Source/app/build.py    # writes Asc-TRUSS/ASC-Truss.html
```

## Changing things (rule 11)
1. Branch from `main`. Change data in `data/`, never as a number in code.
2. Rebuild the HTML pages and commit them with the source (CI checks they match).
3. Open a PR. CI runs the tests, the literal guard and the before/after results compare. Every changed result is listed and explained in the PR.
4. Merge and release only on Tom's approval. Before releasing, check the local copy matches GitHub (`git status`, `git fetch && git diff origin/main`).
