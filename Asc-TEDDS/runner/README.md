# ASC-TEDDS runner

Runs a `*.tedds-job.json` (saved by ASC-TEDDS.html) through Tekla Tedds 2025 (27.0.1.19) and writes
the calcs, a calc pack and `results.json` for the app's Results tab.

## Running it

- **Double-click `Run TEDDS.bat`** (in the Asc-TEDDS folder) and pick the job file, or
- **drag the job file onto `Run TEDDS.bat`**, or
- from a prompt: `python runner\tedds_runner.py "<job>.tedds-job.json" [--only B-GB1,C-C1] [--timeout 90] [--keep-vars]`

Progress shows in the console. The window waits for a key at the end.

Needs Python 3 with `pywin32` and `pypdf` (`pip install --user pywin32 pypdf`). Without pypdf the
calc pack is skipped and the reason goes in `results.json` as `"note"`.

## Output

A folder beside the job file: `<job name> - TEDDS output\`

| File | What |
|---|---|
| `<id>.pdf` | Tedds calc output (calc text only, no title block) |
| `<id>.ted` | Tedds document: the template with the run's variables and output. Opens in Tedds; printing it from Tedds gives the page frame/title block (CalcsBy/CalcDate filled from the job) |
| `<jobNo> - Calc pack.pdf` | All PDFs merged in job order |
| `results.json` | `finished`, `teddsVersion`, `job`, `calcs[]` with `id, kind, covers, template, status (PASS/FAIL/ERROR), utilisation, message, ted, pdf, error, seconds` |
| `<id>_variables.xml` | Only with `--keep-vars`: every Tedds variable after the run (for checking/mapping) |

## How it works

1. Reads the template `.ted` (job `templateDir`, relative to the Asc-TEDDS folder), its library and
   item (`<FileName>`, `<DataItem><Name>`) and its `<Variables>`.
2. Overwrites the input variables with the job values in Tedds SI units (m, N, N·m, Pa, s). The
   mapping is the `BEAM_MAP` / `COLUMN_MAP` / `WALL_MAP` dicts near the top of `tedds_runner.py`.
3. Removes the template's stored result/summary variables, so an old result can never be reported.
4. Adds `_CalcUI = 0`, which runs the library calc **without its input wizard**, then calls
   `Tedds.Calculator.InitializeCalc`.
5. Reads every input back and compares it with what was sent. Beams also check that the provided
   steel area equals the job's bars. Any mismatch makes the calc **ERROR** (never PASS on defaults).
6. Result: beam `_CalcResult/_CalcResultUtil/_CalcResultMsg`; column `_ResultColumn/_ResultUtilColumn/_ResultMsgColumn`;
   wall `_Result/_Utilisation`. Column and wall messages also list the design-summary rows.

## Closing Tedds

The runner kills every `TeddsCalc.exe` it started: at the end, on any error, on a per-calc
timeout (default 90 s; then it starts a fresh Tedds and carries on) and on Ctrl+C or closing the
window. A watcher also clicks **Finish** if a calc wizard ever appears, and dismisses plain OK
message boxes (their text goes into the calc's message). Tedds settings are not changed.

## Mapping notes

- **Beam** (`RC beam design`): the templates' "additional bars" (2H16 top and bottom) are set to 0
  bars, because the app has no such input. `V_{Ed,max_s1}` (max shear at support) is set to VEd.
  `span` is not used by this item.
- **Column** (`RC column design`): `h` = depth perpendicular to the y axis (My), `b` = breadth;
  `nb` → `N_{y}` (bars per face parallel to y = along b), `nh` → `N_{z}`. Effective lengths are
  entered directly: `l_{0y} = betaY·L`, `l_{0z} = betaZ·L`. The axial load must go in `N_{Ed1}`
  (setting `N_{Ed}` alone is ignored); all of `N_{Ed1}, N_{Ed2}, N_{Ed.max}, N_{Ed.min}, N_{Ed}` are set.
  **Not mapped:** `linkS` (no link-spacing input/shear check in this item), `wk`.
- **Wall** (`Calcs`, RC wall EN1992): per metre run. Crack-width actions are the quasi-permanent
  combination `G + ψ2·Q` (EN 1990 6.5.3) from the wall's characteristic `NGk/NQk`, `MTopGk/MTopQk`,
  `MBotGk/MBotQk` and its load category `qCategory` (ψ2 from `data/codes/en1990_uk.json`).
  Needs job contract version 2; a version 1 job with walls is refused.

## Standalone exe (what is sent out)

`_dev\build\build.bat` builds `Run TEDDS.exe` (PyInstaller, one file, console) with version info
from `_dev\build\version_info.txt`. The exe uses its own folder: `TEDDS Templates\` must sit beside it.
Double-click: uses the `*.tedds-job.json` beside the exe (Y/n, or a numbered list), else offers the
newest job in Downloads (copied in first), else a file picker. Drag-and-drop of a job also works.

Output goes beside the job in `<jobNo> Rev <revision> - TEDDS output` (then ` (2)`, ` (3)`; never
overwritten). The folder also holds `<jobNo> - TEDDS summary.xlsx`, `run log.txt` (technical detail
and tracebacks; never shown on screen) and a copy of the job file. `--no-open` stops it opening
Explorer at the end. The outgoing package is `C:\Dev\Asc-tools\Outgoing\Asc-TEDDS` (+ `.zip`).
