# Tekla Tedds 2025 – scripting API findings

Investigated 2026-11-21 on this PC. Read-only: no Tedds settings changed and nothing installed. Every TeddsCalc.exe I started has been closed.

Supporting files in this folder:

| File | Contents |
|---|---|
| `tedds_api_signatures.txt` | Full reflection dump of the interop assemblies (all types/methods/props/enums) |
| `tedds_com_progids.txt` | All Tedds/Tekla/Expresso COM ProgIDs → CLSID → server |
| `dump_tedds_api.ps1` | Script that produced the signature dump |
| `smoke_calc.py` | Calculator smoke test (Eval, InitializeCalc, events) |
| `batch_test.py` | Batch test – several InitializeCalc runs with edited inputs, saves RTF/PDF/variables |
| `run_step.ps1` | Runs a test with a timeout and dumps any Tedds windows if it hangs |
| `run_autofinish.ps1` | Runs `batch_test.py` and auto-clicks **Finish** on the calc's input dialog (works) |
| `batch_H_wrapped_inputs.pdf/.rtf/_variables.xml` | Output from a successful run with edited inputs (h=600, M=150 kNm, V=80 kN) |

---

## 1. Install

| Product | Version | Location |
|---|---|---|
| Tekla Tedds (32-bit app – the main install) | 27.0.1.19 | `C:\Program Files (x86)\Tekla\Structural\Tedds\` |
| Tekla Tedds 64-bit (interop/Word add-in parts only) | 27.0.1.19 | `C:\Program Files\Tekla\Structural\Tedds\` |
| Tedds Engineering Library | 27.0.1.3 | `C:\ProgramData\Tekla\Structural\Tedds\` |

**Key executables (x86 folder):** `Tedds.exe` (COM server for Tedds.Application), `TeddsCalc.exe` (COM server for **Tedds.Calculator**), `TeddsCalcCommand.exe`, `TedToPdf.exe`, `TeddsAPITester.exe`/`.dll` (Tekla's own API test harness), `ExpressionPad.exe`, `LibraryAccessSystem.exe`, `CalcDesigner.exe`, `Interface Designer.exe`.

**.NET interop assemblies** (identical copies in both folders, all v27.0.1.19, MSIL, CLR v4.0.30319 = .NET Framework 4.x, not strong-named):

- `Tedds.TeddsCalcIA.dll` – `Tekla.Structural.InteropAssemblies.TeddsCalc` (Calculator)
- `Tedds.TeddsIA.dll` – `Tekla.Structural.InteropAssemblies.Tedds` (Application/Documents/Document/Project)
- `Tedds.ExpressoLibIA.dll` – the Expresso expression engine (ExprVariables, ExprVariableFile, …)
- `Tedds.RtfToPdfIA.dll` – RtfToPdf (`CreatePdf`, `CreatePdfFile`)
- `Tedds.Interop.dll` – helper classes (Settings, Placeholders, VariableFile, TeddsApps, …)
- also `Tedds.LibraryAccessSystemIA.dll`, `Tedds.DataLibraryLibIA.dll`, `Tedds.ClipLibIA.dll`, `Tedds.BuilderIA.dll`, `Tedds.ExprDataFilterLibIA.dll`, `*CtrlLibIA.dll`
- Type libraries: `Tedds.Interop.tlb`, `DocumentLib.tlb`, `TeddsForWord.tlb`, …

**Documentation** (`C:\ProgramData\Tekla\Structural\Tedds\Documentation\`):
- `Tedds Developer Tutorials.pdf` (130 pp) – covers writing calcs, interfaces and libraries. It says nothing about the COM/.NET API.
- `Tedds Developer Tutorials.msi` – tutorial files (not installed).
- `Tedds Function Reference.pdf` (1040 pp) – the expression language. It documents `EvalCalcItem`, `EvalCalcItemIf`, `EvalCalcItemIfExists`, `EvalInterfaceCalcItem`, `SetShowDataGraphs/DataLists/DataTables` (silent data-tool processing), etc.
- `Tedds Engineering Library (GB).pdf` – engineering library manual.
- No `.chm` and no API sample code are shipped.

## 2. COM registrations (all 32-bit, under `HKCR\WOW6432Node\CLSID`)

| ProgID (version-independent; `.1` versions also exist) | CLSID | Server |
|---|---|---|
| **Tedds.Calculator** | {17FD44A6-7A17-43DC-BDAB-2D2B253A0DA4} | LocalServer32 `C:\Program Files (x86)\Tekla\Structural\Tedds\TeddsCalc.exe` (out-of-process, so it works from 64-bit clients) |
| **Tedds.Application** | {B345976B-33BB-4C09-8C66-E150CB6DCA66} | LocalServer32 `...\Tedds\Tedds.exe` |
| Tedds.Document | {F314EBE3-188B-4DCD-9A84-3F503253AA1D} | Tedds.exe |
| Tedds.Documents | {91FB8FC3-A460-463A-877E-60BA31ED18D8} | Tedds.exe |
| Tedds.Project | {DED3FD03-1B71-4543-BDC7-789B860F7E2D} | Tedds.exe |
| Tedds.ProjectItems / ProjectFileItem / ProjectFolderItem | {B6A0EC09-…} / {A58FC10F-…} / {5B36309D-…} | Tedds.exe |
| Tedds.LibraryCalcItem | {B02CE317-F90A-4F37-B7FF-B04B256708EF} | Tedds.exe |
| Tedds.BimProject | {D6991ABF-548D-4011-BBB1-3732DE400E00} | Tedds.exe |
| Tedds.LibraryAccessSystem | {CAB91925-5E19-4658-8920-76194F9F2850} | LibraryAccessSystem.exe |
| Tedds.SectionDesigner.Application / DataGraph.Application / DataTable.Application | … | their .exe |
| Tekla.RtfService.RtfToPdf | {429C09A1-8C62-40DB-A6B4-53CFD9663E12} | **InprocServer32 x86 only** `...\RtfToPdf.dll` (needs a 32-bit client process) |
| ExpressoLib.Expresso | {7F7372A5-2D78-48CF-8CEC-18E38B8F1686} | InprocServer32 `ExpressoLib.dll` (x64 and x86) |
| TEDDS.StatementBuilder | {EE53A1F3-…} | Builder.dll (x64 and x86) |
| Tekla.Structural.TeddsDocument / TeddsTemplate | {5B104C25-…} / {EC4A6AD9-…} | mscoree (.NET) |

There are also many `ExpressoLib.*`, `ExpressoCtrlLib.*`, `DataLibraryLib.*` and Tekla licensing ProgIDs. They are all listed in `tedds_com_progids.txt`.

## 3. API surface (key parts; full list in `tedds_api_signatures.txt`)

### Calculator – `Tedds.Calculator` (`ICalculator` {A43BFA70-…} + `ICalculatorEx` {60DE2654-…})
```
void   Initialize([opt] string inputRtf, [opt] string variables, [opt] string sectionName, [opt] int sectionId, [opt] int pageWidth, [opt] int pageHeight)
void   InitializeCalc(string calcFileName, string calcItemName, [opt] string variables, [opt] string sectionName, [opt] int sectionId, [opt] int pageWidth, [opt] int pageHeight)
void   InitializeCalculator([opt] string variables, [opt] string sectionName, [opt] int sectionId, [opt] int pageWidth, [opt] int pageHeight)
bool   StartCalculating(string itemRtf, [opt] string variables, [opt] sectionName, [opt] sectionId, [opt] pageWidth, [opt] pageHeight)
void   EndCalculating()
bool   CalculateRtf(string templateRtf, string itemRtf, string variables, int width, int height, string sectionName, int sectionId)   // ICalculatorEx
bool   Calculate(object wordApplication, string itemRtf, string variables, string sectionName, int sectionId, int width, int height) // ICalculatorEx
string GetOutput([opt] OutputFormat format)          // Rtf=1, Pdf=2
string GetVariables([opt] VariableFormat format)     // Xml=1
string GetVariables2(format, bool includeTemporaryVariables)
string GetVariables3(format, bool includeTemporaryVariables, bool includeModifiedAttribute)
void   SetVariables(string variables, [opt] VariableFormat format)
void   CopyOutputToClipboard([opt] OutputFormat)
IFunctions Functions {get}
CalcStatus Status {get}        // NotInitialized=0, Ok=1, Interrupted=2, Aborted=-1
bool   CalculatedEvents / CalculatingErrorEvents / CalculatingProgressEvents / UndefinedVariableEvents {get;set}
void   SetOwnerWindow(int hwnd); void SetForegroundWindow(int hwnd); int WindowHandle {get}
void   Attach(int process, object licenseService); void InitializeProgressWindow(string); void SetProgressText(string); void FinishProgress()
void   ShowProgressLog(bool); void CloseProgressLog(); bool IsProgressLogEnabled {get;set}
int    MessageBoxError(string); int MessageBoxQuestion(string)
int    VersionMajor/VersionMinor/VersionLibraryMajor/VersionLibraryMinor {get}   // returned 27/0/27/0
```
`IFunctions`:
```
ICalcValue Eval(string expression)
ICalcValue GetVar(string name)
ICalcValue SetVar(string name, object value, [opt] string units, [opt] string attributes)
ICalcValue SetVarExpr(string name, string value, [opt] string attributes)
bool       VarExists(string name)
int        AddSection();  bool SetSection([opt] int sectionId, [opt] string name)
```
`ICalcValue`: `double ToDouble([opt] string units)`, `string ToString([opt] units, [opt] CalcValueFormat, [opt] int precision)`, `int ToInt()`, `bool ToBool()`, `CalcValueType Type` (Number=1, String=2, Expression=3), `bool IsDimensionless`, `double Length/Mass/Time/Degrees` (dimension exponents).

The event interface `ICalculatorExEvents` {B4B78AC5-…} is the source interface of the coclass:
```
Calculated(Expresso, ExprRTFFilter, ExprOutputs, string variableXml)
CalculatingError(CalcErrorType type, uint code, string context, string message, string expression, uint options, out CalcStatus status)
CalculatingProgress(CalcProgressEvent ev, uint value, string text, out CalcStatus status)
UndefinedVariable(string name, out string value)
UndefinedVariable2(string name, out string value, out string attributes)
```

There is **no `EvalCalcItem` method** on the API. `EvalCalcItem` is a function of the expression language, so you call it as `Functions.Eval('EvalCalcItem("<lbr>", "<item>", Append)')`. `InitializeCalc(lib, item, vars)` does the same job directly.

### Tedds application object model – `Tedds.Application` (runs Tedds.exe)
```
Application: Activate(), Document ActiveDocument, Documents Documents, Project Project, Quit(bool saveChanges),
             bool Visible {get;set}, TdsWindowState WindowState, Move/Resize, Version/Build/VersionMajor/Minor..., WindowHandle
             events: ProjectCreated/Opened/Closed, DocumentExported, ProjectBimProjectModified
Documents:   Document Add(); Document Add2(string libraryFileName, string libraryItemName, string variablesXml);
             Document Add3(string documentName, string libraryFileName, string libraryItemName, string variablesXml, string outputRtf);
             Document Open(string filePath); Close(bool saveChanges); Save(); int Count; Item[object]; GetEnumerator()
Document:    Calculate(); TdsCalcStatus Calculate2(); Save(); SaveAs([opt] object fileName); SaveAsPdf([opt] object fileName);
             Close([opt] object saveChanges); string VariablesXml {get;set}; object CalcItem {get};
             FullName/Name/Path; bool Saved; BimObjectId; Activate()
Project:     New(name); Open(fileName); Save(); SaveAs(); string[] SaveAsPdf(string folderName, object options /*TdsProjectSavePdf flags*/);
             Calculate(); Close(); SendToWord(bool loadTedds); RootFolder; IsOpen; BimProject; SetBimProject(...)
ProjectItems: AddDocument(Document), AddFile(path), AddFolder(name), AddFromPath(path), Remove(item), Count, Item[]
LibraryCalcItem: CalcName, fileName, ItemName
TdsProjectSavePdf: OneFilePerDocument=1, ToDocumentFolder=2, HideOptions=4, HideProgress=8, InsertDocPageBreaks=16
```
I did **not** test the Application route, because it starts the full Tedds GUI. See the recommendations at the end.

### RtfToPdf – `Tekla.RtfService.RtfToPdf` (x86 in-proc only)
`string CreatePdf(string rtf, [opt] bool convertEmftoBmp, [opt] int scale)`, `void CreatePdfFile(string rtf, string filePath, [opt] bool, [opt] int)`. You don't need it: `Calculator.GetOutput(2)` already returns a PDF.

## 4. Libraries

- `$(SysLbrDir)` = `C:\ProgramData\Tekla\Structural\Tedds\System Libraries\` (from `HKLM\SOFTWARE\WOW6432Node\Tekla\Structural\Tedds\Common\SysLbrDir`). Other placeholders are also there: `TemplatePath`, `SysSetDir`, `SysExcelDir`. User placeholders (`UserLbrDir` etc.) are under `HKCU\Software\Tekla\Structural\Tedds\27.0\Profiles\Default\Place Holders`.
- The default output template is `$(TemplatePath)Tedds\Arial A4\Tedds Calc 1 (Arial).tet`.

**EN1992 (UK) RC libraries present** (sizes in bytes):
- `RC member design-EN1992-si-engb.lbr` (1,510,857) – the current beam library ("RC member EN1992 calc module" v3.0.00; RC beam design calc version 3.3.12), plus `RC member design-EN1992-x-engb.lbr` and `RC member design-EN1992-x-x.lbr` (notes, e.g. item "RC beam design notes")
- `RC column design-EN1992_1-si-engb.lbr` (1,327,098)
- `RC wall-EN1992_1-si-engb.lbr` (589,824)
- `RC beam design-EN1992_1-si-engb.lbr` (603,413) – the older beam library
- `RC rectangular column-EN1992_1-si-engb.lbr` (32,768) – a backwards-compatibility stub
- also: `RC slab-EN1992_1-si-engb.lbr`, `RC beam torsion design-EN1992-si-engb.lbr`, `RC Corbel design-EN1992-si-engb.lbr`, `RC nib design-EN1992-si-engb.lbr`, `RC raft foundation-EN1992-si-engb.lbr`, `RC stair design-EN1992-si-engb.lbr`, `Concrete design toolkit-EN1992_1-si-engb.lbr`, `Concrete design (EC2).lbr`, Precast *-EN1992-* libraries, `RC crack width.lbr`, `RC defaults-x-x-x.lbr`, `Reinforcement schedule.lbr`, `GB Concrete specification BS8500.lbr`, and BS8110/ACI/AS/CSA versions.

**.lbr format:** a proprietary binary container (header like `C8 0D 17 00 00 00 00 00 …`, with streams `libentry_data.dat`, `libentry_index`, `libentry_nameindex`). It is **not** XML, OLE or zip, and the item bodies are compressed. Some item names can be seen as plain strings in the name index, but you can't get a complete, reliable list that way. Names I could see:
- RC member design-EN1992: `RC beam design`, `RC beam analysis and design`, `RC 2D analysis & design`, `RC member design interface`, `RC member design module`, `RC member sketch module`, `Bending moment check`, `Shear check`, `Initialise bending expressions`, `Nominal cover out/sum`, `Rectangular check out/sum`, `NDP GB/IE/MY/NO/SE/SG/Recommended`, …
- RC column design-EN1992_1: `RC column design` (from the template), plus internal items such as `Design mt slender y/z`, `2nd order …`, `M of R …`, `Eff length …`, `NDP G…`
- RC wall-EN1992_1: `RC wall interface`, `RC wall calc module`, `RC wall autocalc module`, `RC wall design variables`, `Preview sketch calc module`, `NDP …`. The template uses the item **`Calcs`**.
- For an authoritative list, open the library in Tedds' *Library Access System* or *Calc Designer* (GUI).

**Templates in `C:\Dev\Asc-tools\Asc-TEDDS\TEDDS Templates`** (all `<CalcItem type="LibItem">`):

| .ted file | CalcItem `<FileName>` | `<DataItem><Name>` | LongName |
|---|---|---|---|
| RC Beam - 1T + 1B.ted (and 1T+2B, 2T+1B, 2T+2B) | `$(SysLbrDir)RC member design-EN1992-si-engb.lbr` | `RC beam design` | RC beam design (EN1992) |
| RC Beam + Analysis - 1T + 1B.ted (and 1T+2B, 2T+1B, 2T+2B) | `$(SysLbrDir)RC member design-EN1992-si-engb.lbr` | `RC beam analysis and design` | RC beam analysis & design (EN1992) |
| **RC Column.ted** (new) | `$(SysLbrDir)RC column design-EN1992_1-si-engb.lbr` | `RC column design` | RC column design (EN1992) |
| **RC Wall.ted** (new) | `$(SysLbrDir)RC wall-EN1992_1-si-engb.lbr` | `Calcs` | RC wall design (EN1992) |

A .ted file is plain XML (`<TeddsDocument>`). It contains an embedded template RTF, `<CalcProperties>` (Locale=GB, BaseUnits=SI), `<CalcItems><CalcItem><FileName/><DataItem><Name/><LongName/></DataItem><OutputItems>` (the RTF output), and `<VariableSections><VariableSection ID="0"><Variables><Variable [Expression="Yes"]><Name/><Value Type="Dim|String|Expression" [Length=".." Mass=".." Time=".."]>SI value</Value></Variable>…`.

## 5. Smoke test results (Python 3.15 + pywin32 312, 64-bit Python → out-of-proc TeddsCalc.exe)

**What worked:**
1. `win32com.client.Dispatch("Tedds.Calculator")` starts `TeddsCalc.exe`. The first call takes about 4–10 s (licence/startup). No licence prompt appeared.
2. `calc.Initialize()` → Status 1. `calc.Functions.Eval("1+1").ToString()` → `"2.000"`, `.ToDouble()` → `2.0`.
   - Units syntax: `2.5m` or `2.5*1m` works. `ToDouble()` returns SI base units (2.5). `(2.5m)/(1mm)` → 2500. `2.5[m]` is invalid (error 161 "expression contains an unexpected delimiter").
   - `Functions.SetVar("b", 300, "mm")` → `GetVar("b").ToString()` = `0.300`, `ToDouble("mm")` = 300.0.
3. **Errors open a modal dialog by default.** Without an event handler, an expression error opens the modal "Expression Error" dialog (Continue / Interrupt / Abort) in TeddsCalc.exe and the COM call blocks forever. **Fix:** attach the event sink with `DispatchWithEvents` and set `calc.CalculatingErrorEvents = True`. Then no dialog appears, `OnCalculatingError` gets type/code/message/expression, and the COM call raises a `pywintypes.com_error` (-2147352567, inner hresult -2147024809 / E_INVALIDARG) instead. Undefined variables also fire `OnUndefinedVariable` (if `UndefinedVariableEvents = True`) before error 107 "undefined variable 'x'".
4. **`InitializeCalc` with the RC beam item works**, giving results, RTF and PDF:
   `calc.InitializeCalc("$(SysLbrDir)RC member design-EN1992-si-engb.lbr", "RC beam design", variablesXml)` takes about 4–15 s, then Status = 1.
   - Results come from `calc.Functions.GetVar(name).ToString()`. Useful variables: `_CalcResult` ("PASS"/"FAIL"), `_CalcResultMsg` ("Section check (1 pass, 0 fail)"), `_CalcResultUtil` (governing utilisation, e.g. 0.706), `_CalcName`, `_CalcVersion` (3.3.12), `_TabOutput1..n` / `_TabShearOutput1` (summary-table rows, `@`-delimited), `_Preview1..3` (tab-delimited Top/Bottom/Shear: units, prov, req, util, pass), `_Check1_bot/_top/_v`, `_Zone1BotU_{s1}`, `_ResultFire`, `_SectionStatus_{s1}`.
   - `calc.GetVariables()` returns the full XML (`<VariableSections xmlns="http://www.cscworld.com/Tedds/VariableSections"><VariableSection Id="0"><Variables>…`), about 93 kB and 544 variables.
   - `calc.GetOutput(1)` returns RTF (about 140 kB) with the full calc text.
   - `calc.GetOutput(2)` returns a **PDF packed two bytes per character in a BSTR**. Recover it with `pdf_str.encode("utf-16-le", "surrogatepass")` to get valid bytes starting `%PDF-1.6` and ending `%%EOF`. I checked one: 4 pages, "RC BEAM DESIGN …". The PDF has no company title block (the calc output only, not the .tet template page frame).
5. **Variables format matters.** If you pass only the bare `<Variables>…</Variables>` block from the .ted, it is **silently ignored** and the calc runs on library defaults. You must wrap it: `<VariableSections xmlns="http://www.cscworld.com/Tedds/VariableSections"><VariableSection Id="0"><Variables>…</Variables></VariableSection></VariableSections>`.
6. **Input variable names are per section** (beam item): `h_{s1}`, `b_{s1}`, `M_{pos_s1}` (and `M_{neg_s1}`, `M_{pos_QP_s1}`), `V_{s1}`. Plain `h`, `b`, `M` and `V_{Ed}` are derived and get overwritten. Values are in SI base units (m, N, N·m, Pa). Confirmed with the wrapped XML plus `h_{s1}=0.6`, `M_{pos_s1}=150000`, `V_{s1}=80000`: output showed `h=0.600`, `M_{pos_s1}=150 kNm`, `V_{Ed}=80 kN`, and the summary row `"@Moment pos (150.0 kNm)@mm^(2)@1005@661@@0.658@PASS@"`.

**The blocking issue: the interface dialog.** `InitializeCalc` on the "RC beam design" item opens the calc's input wizard ("RC beam design EN1992 with the UK national annex (v3.3.12)": < Back / Finish / Cancel / Section details… / Design options… …) as a modal window in TeddsCalc.exe. It blocks until someone clicks Finish.
- In 6 consecutive runs (unchanged template, edited inputs, an extra dummy variable, and re-runs) the dialog appeared every time and the call hung.
- In my first 2 runs it returned without me clicking anything. I can't explain that. The most likely cause is that someone clicked Finish on the desktop. Treat the dialog as **always shown**.
- Neither `CalculatingErrorEvents` nor `CalculatingProgressEvents` suppresses it. A `_CalcUI` variable has no effect, and the Function Reference documents no such switch.
- **Workaround that works (tested):** a watcher that finds the visible `#32770` window owned by the TeddsCalc.exe process and sends `BM_CLICK` (0x00F5) to its enabled "Finish" button (`run_autofinish.ps1`). With that, 5 calcs ran back-to-back in one Calculator, about 4–14 s each, all Status=1, PDF/RTF/variables saved. "Finish" accepts the values that were passed in.
- One Calculator instance can be reused for several `InitializeCalc` calls. Each call re-initialises from the variables passed.
- `TeddsCalc.exe` **stays running after the client releases the object** (still alive 3–5 s later). The runner should kill the TeddsCalc PID it spawned when it finishes. I killed every one I started.

**Exact working code (Python):**
```python
import re, pythoncom, win32com.client
LIB  = r"$(SysLbrDir)RC member design-EN1992-si-engb.lbr"
ITEM = "RC beam design"

class CalcEvents:
    def OnCalculatingError(self, etype, code, ctx, msg, expr, options, status=None):
        print("Tedds error", code, msg, expr); return -1        # Aborted -> COM call raises, no modal dialog
    def OnUndefinedVariable(self, name, value=None):
        return ""

def wrap(vars_block):  # vars_block = '<Variables>…</Variables>' taken from a .ted
    return ('<VariableSections xmlns="http://www.cscworld.com/Tedds/VariableSections">'
            '<VariableSection Id="0">' + vars_block + '</VariableSection></VariableSections>')

def set_var(xml, name, value):  # SI base units
    pat = re.compile(r"(<Name>" + re.escape(name) + r"</Name>\s*<Value[^>]*>)(.*?)(</Value>)", re.S)
    return pat.sub(lambda m: m.group(1) + str(value) + m.group(3), xml, count=1)

pythoncom.CoInitialize()
calc = win32com.client.DispatchWithEvents("Tedds.Calculator", CalcEvents)
calc.CalculatingErrorEvents = True
calc.UndefinedVariableEvents = True

ted  = open(r"C:\Dev\Asc-tools\Asc-TEDDS\TEDDS Templates\RC Beam - 1T + 1B.ted", encoding="utf-8").read()
vars_block = re.search(r"<Variables>.*?</Variables>", ted, re.S).group(0)
for n, v in (("h_{s1}", 0.6), ("b_{s1}", 0.3), ("M_{pos_s1}", 150e3), ("V_{s1}", 80e3)):
    vars_block = set_var(vars_block, n, v)

calc.InitializeCalc(LIB, ITEM, wrap(vars_block))   # NB: input wizard pops up -> needs auto-"Finish" watcher (see run_autofinish.ps1)
f = calc.Functions
print(f.GetVar("_CalcResult").ToString(), f.GetVar("_CalcResultUtil").ToDouble(), f.GetVar("_CalcResultMsg").ToString())
open("out.rtf", "w", encoding="utf-8").write(calc.GetOutput(1))
open("out.pdf", "wb").write(calc.GetOutput(2).encode("utf-16-le", "surrogatepass"))
open("out_vars.xml", "w", encoding="utf-8").write(calc.GetVariables())
```

## 6. Runner language options

- **Python 3.15.1 (64-bit)** at `C:\Users\User\AppData\Local\Python\pythoncore-3.15-64\python.exe`, with **pywin32 312** and lxml 6.1.3 installed (comtypes not installed). pymupdf/fitz and pypdf 7.0.0 are also available. COM late binding plus events (`DispatchWithEvents`) were proven working above.
- **.NET:** dotnet SDKs 8.0.428, 9.0.321 and 10.0.404, with runtimes 8/9/10 (incl. WindowsDesktop) and 3.1. .NET Framework 4.8.1 (release 534296) with `csc.exe`. Windows PowerShell 5.1. The interop assemblies target .NET Framework 4 (MSIL). They load in PS 5.1 / net48, and can be referenced from net8+ on Windows (COM interop), though that last part is untested here.
- **Recommendation:** Python + pywin32 (already working, simplest). Use a Win32 watcher thread (ctypes `EnumWindows`/`SendMessage` or pywinauto) to auto-click **Finish** on the calc interface, and kill the spawned TeddsCalc.exe at the end.

## 7. Open points / next steps
- Find a supported way to skip the input wizard. Options to try:
  - (a) `Documents.Add2(lib, item, varsXml)` + `Document.Calculate2()` + `SaveAsPdf` on a hidden `Tedds.Application`. This would also apply the house .tet template, but it may show the same wizard.
  - (b) Call the non-interface module items directly (e.g. "RC member design module" / "RC wall calc module") via `EvalCalcItem`. The required variable set is unknown.
  - (c) Ask Tekla support whether there is a "no interface" flag for library calcs.
- Map the input variable names for the column (`RC column design`) and wall (`Calcs`) items, as was done for the beam (`h_{s1}`, `b_{s1}`, `M_{pos_s1}`, `V_{s1}`). Read them from the `<Variables>` block of `RC Column.ted` / `RC Wall.ted` and confirm with one run each.
- The PDF from `GetOutput(2)` has no TPS title block. For house style, either use the Application/Document route with the .tet template, or stamp the PDF afterwards.

## 8. Update 2026-11-21 (runner build) – wizard solved, column/wall mapped

- **`_CalcUI = 0` in the wrapped variables XML runs the library calc with no input wizard.** Found from `TeddsCalcCommand.exe -ui (enabled/disabled/hidden)`, which appends a `_CalcUI` Dim variable. Values 1, 2 and 3 still showed the wizard. The earlier "no effect" test used the unwrapped XML, which is ignored anyway. Tested on beam, column and wall.
- With the wizard + auto-Finish the **RC wall** item kept the template's stored summary (`_Preview*`, `_TableSubs*`, `_Utilisation`) and did not converge the neutral-axis iteration (F ≠ N_Ed). With `_CalcUI = 0` everything is recalculated. The runner uses 0 and also deletes stored result variables before each run.
- **Column axial load** comes from `N_{Ed1}` (and `N_{Ed2}`). The library sets `N_{Ed} = StrListGet(_AxialLoadCasesList, _LoadCaseIndex)`, so setting `N_{Ed}` alone is ignored.
- **Beam templates** include "additional bars" (2H16 top/bottom) that count in `A_{s,prov}`. Set `N_{s1_add_t_L1}` etc. to 0. Setting the layer count `N_{s1_add_tL}` to 0 breaks the calc (undefined `A_{s,s1_add_t_L}`). `V_{Ed,max_s1}` (max shear at support) is a separate input.
- `TedToPdf.exe <folder>` converts .ted files via Tedds.exe and closes it itself. Runner .ted output opened and converted fine, with the page frame/title block.
- Runner: `..\runner\tedds_runner.py`; mapping dicts and notes in `..\runner\README.md`.
