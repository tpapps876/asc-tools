"""Smoke test for the Tedds 2025 Calculator COM API (Tedds.Calculator, out-of-proc TeddsCalc.exe).

Usage:  python smoke_calc.py <step> [outdir]
  step = eval     -> Initialize + Functions.Eval("1+1")
  step = initcalc -> InitializeCalc(lib, item, variablesXml from .ted) then GetVariables/GetOutput
  step = evalitem -> InitializeCalculator(variablesXml) + Eval('EvalCalcItem(...)')
Each step is run in its own process by the caller so a hung dialog can be killed.
"""
import os
import re
import sys
import time
import traceback

import pythoncom
import win32com.client

LIB = r"$(SysLbrDir)RC member design-EN1992-si-engb.lbr"
ITEM = "RC beam design"
TED = r"C:\Dev\Asc-tools\Asc-TEDDS\TEDDS Templates\RC Beam - 1T + 1B.ted"


def ted_variables_xml(path):
    txt = open(path, encoding="utf-8").read()
    m = re.search(r"<Variables>.*?</Variables>", txt, re.S)
    return m.group(0)


def log(*a):
    print(f"[{time.strftime('%H:%M:%S')}]", *a, flush=True)


ERRORS = []


class CalcEvents:
    """Event sink for ICalculatorExEvents. Out-params are returned from the handler."""
    def OnCalculatingError(self, errorType, errorCode, context, message, expression, options, status=None):
        ERRORS.append((errorType, errorCode, context, message, expression))
        log(f"  EVENT CalculatingError type={errorType} code={errorCode} msg={message!r} expr={expression!r} ctx={context!r}")
        return int(os.environ.get("TEDDS_ERR_STATUS", "1"))  # CalcStatus: 1 Ok(continue) 2 Interrupted -1 Aborted

    def OnCalculatingProgress(self, progressEvent, progressValue, text, status=None):
        if text:
            log(f"  EVENT Progress {progressEvent} {progressValue} {text!r}")
        return 1

    def OnUndefinedVariable(self, name, value=None):
        log(f"  EVENT UndefinedVariable {name!r}")
        return ""

    def OnCalculated(self, *args):
        log("  EVENT Calculated")


def main():
    step = sys.argv[1]
    outdir = os.path.dirname(os.path.abspath(__file__))
    pythoncom.CoInitialize()
    if os.environ.get("TEDDS_EVENTS", "1") == "1":
        calc = win32com.client.DispatchWithEvents("Tedds.Calculator", CalcEvents)
        calc.CalculatingErrorEvents = True
        calc.CalculatingProgressEvents = os.environ.get("TEDDS_PROGRESS", "0") == "1"
        log("event sink attached (CalculatingErrorEvents=True)")
    else:
        calc = win32com.client.Dispatch("Tedds.Calculator")
    log("created Tedds.Calculator; VersionMajor/Minor =", calc.VersionMajor, calc.VersionMinor,
        "lib", calc.VersionLibraryMajor, calc.VersionLibraryMinor)

    if step == "eval":
        calc.Initialize()  # all args optional
        log("Status after Initialize:", calc.Status)
        v = calc.Functions.Eval("1+1")
        log("Eval('1+1') ->", v.ToDouble(), "|", v.ToString())
        for expr in sys.argv[3:]:
            log("Eval", repr(expr), "...")
            try:
                v = calc.Functions.Eval(expr)
                log("  ->", v.ToString(), "| Type", v.Type, "| ToDouble()", v.ToDouble(), "| Status", calc.Status)
            except Exception as e:
                log("  EXCEPTION:", e)
        log("SetVar b=300 mm ...")
        calc.Functions.SetVar("b", 300, "mm")
        log("  GetVar(b).ToString() ->", calc.Functions.GetVar("b").ToString())
        log("  GetVar(b).ToDouble('mm') ->", calc.Functions.GetVar("b").ToDouble("mm"))

    elif step in ("initcalc", "initcalc_noui"):
        vars_xml = ted_variables_xml(TED)
        if step == "initcalc_noui":
            # try to suppress the interface via a _CalcUI variable (undocumented guess)
            vars_xml = vars_xml.replace("<Variables>",
                "<Variables>\n<Variable>\n<Name>_CalcUI</Name>\n<Value Type=\"Dim\">0</Value>\n</Variable>", 1)
        log("variables xml length", len(vars_xml))
        t = time.time()
        calc.InitializeCalc(LIB, ITEM, vars_xml)
        log(f"InitializeCalc returned in {time.time()-t:.1f}s; Status =", calc.Status)
        dump(calc, outdir, step)

    elif step == "evalitem":
        vars_xml = ted_variables_xml(TED)
        calc.InitializeCalculator(vars_xml)
        log("Status after InitializeCalculator:", calc.Status)
        expr = f'EvalCalcItem("{LIB}", "{ITEM}", Append)'
        t = time.time()
        v = calc.Functions.Eval(expr)
        log(f"Eval(EvalCalcItem) -> {v.ToString()} in {time.time()-t:.1f}s; Status =", calc.Status)
        dump(calc, outdir, step)

    log("done")


def dump(calc, outdir, tag):
    for name in ("_CalcResult", "M_{Ed}", "UF", "_CalcUI"):
        try:
            if calc.Functions.VarExists(name):
                log(f"  {name} =", calc.Functions.GetVar(name).ToString())
            else:
                log(f"  {name}: not defined")
        except Exception as e:  # noqa
            log(f"  {name}: error {e}")
    xml = calc.GetVariables()  # VariableFormat.Xml = 1 (default)
    open(os.path.join(outdir, f"out_{tag}_variables.xml"), "w", encoding="utf-8").write(xml)
    log("GetVariables() length", len(xml))
    rtf = calc.GetOutput(1)  # OutputFormat.Rtf = 1
    open(os.path.join(outdir, f"out_{tag}_output.rtf"), "w", encoding="utf-8").write(rtf or "")
    log("GetOutput(Rtf) length", len(rtf or ""))
    try:
        pdf = calc.GetOutput(2)  # OutputFormat.Pdf = 2
        log("GetOutput(Pdf) type", type(pdf).__name__, "length", len(pdf or ""))
        if pdf:
            data = pdf.encode("latin-1", "ignore") if isinstance(pdf, str) else bytes(pdf)
            open(os.path.join(outdir, f"out_{tag}_output_pdf.bin"), "wb").write(data)
            log("  first bytes:", data[:16])
    except Exception as e:
        log("GetOutput(Pdf) error:", e)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
