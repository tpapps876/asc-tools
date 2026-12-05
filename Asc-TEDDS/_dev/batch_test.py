"""Batch test: one Tedds.Calculator, several InitializeCalc runs with modified inputs, PDF + results out.

python batch_test.py
"""
import os
import re
import sys
import time

import pythoncom
import win32com.client

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = r"$(SysLbrDir)RC member design-EN1992-si-engb.lbr"
ITEM = "RC beam design"
TED = r"C:\Dev\Asc-tools\Asc-TEDDS\TEDDS Templates\RC Beam - 1T + 1B.ted"


def log(*a):
    print(f"[{time.strftime('%H:%M:%S')}]", *a, flush=True)


class CalcEvents:
    def OnCalculatingError(self, errorType, errorCode, context, message, expression, options, status=None):
        log(f"  CalculatingError type={errorType} code={errorCode} msg={message!r} expr={expression!r}")
        return -1  # Aborted -> InitializeCalc raises instead of showing the modal dialog

    def OnUndefinedVariable(self, name, value=None):
        log(f"  UndefinedVariable {name!r}")
        return ""


def ted_variables_xml(path):
    txt = open(path, encoding="utf-8").read()
    return re.search(r"<Variables>.*?</Variables>", txt, re.S).group(0)


def set_var(xml, name, value):
    """Replace the <Value> of variable `name` (SI base units) in a <Variables> block."""
    pat = re.compile(r"(<Name>" + re.escape(name) + r"</Name>\s*<Value[^>]*>)(.*?)(</Value>)", re.S)
    new, n = pat.subn(lambda m: m.group(1) + str(value) + m.group(3), xml)
    if n != 1:
        raise KeyError(f"{name}: {n} matches")
    return new


def run(calc, tag, xml):
    t = time.time()
    try:
        calc.InitializeCalc(LIB, ITEM, xml)
    except Exception as e:
        log(f"{tag}: InitializeCalc raised {e}")
        return
    f = calc.Functions
    res = {n: f.GetVar(n).ToString() for n in ("_CalcResult", "_CalcResultMsg", "_CalcResultUtil",
                                                "_TabOutput2", "_TabOutput3", "M_{pos_s1}", "V_{Ed}", "h", "h_{s1}")
           if f.VarExists(n)}
    log(f"{tag}: {time.time()-t:.1f}s Status={calc.Status}", res)
    open(os.path.join(HERE, f"batch_{tag}_variables.xml"), "w", encoding="utf-8").write(calc.GetVariables())
    open(os.path.join(HERE, f"batch_{tag}.rtf"), "w", encoding="utf-8").write(calc.GetOutput(1))
    pdf = calc.GetOutput(2)
    # Returned as a BSTR. Try to recover bytes: either 1 byte per char, or 2 bytes per char (packed).
    raw1 = pdf.encode("latin-1", "replace")
    raw2 = pdf.encode("utf-16-le", "surrogatepass")
    for label, raw in (("latin1", raw1), ("utf16le", raw2)):
        if raw[:5] == b"%PDF-":
            open(os.path.join(HERE, f"batch_{tag}.pdf"), "wb").write(raw)
            log(f"  PDF saved ({label}, {len(raw)} bytes)")
            break
    else:
        log("  PDF header not found; first chars:", [hex(ord(c)) for c in pdf[:8]])


def main():
    pythoncom.CoInitialize()
    calc = win32com.client.DispatchWithEvents("Tedds.Calculator", CalcEvents)
    calc.CalculatingErrorEvents = True
    calc.UndefinedVariableEvents = True
    base = ted_variables_xml(TED)
    cases = sys.argv[1:] or ["A", "B", "C"]
    for c in cases:
        if c == "A":
            run(calc, "A_template", base)
        elif c == "B":   # 300 kNm sagging moment (N.m), should fail / raise utilisation
            run(calc, "B_M300", set_var(set_var(base, "M_{pos_s1}", 300000), "M", 300000))
        elif c == "C":   # depth 600 mm
            run(calc, "C_h600", set_var(base, "h", 0.6))
        elif c == "E":   # same value, different text -> does any textual change trigger the UI?
            run(calc, "E_h050", set_var(base, "h", "0.50"))
        elif c == "F":   # inputs untouched, extra unrelated variable appended
            run(calc, "F_extra", base.replace("</Variables>",
                '<Variable>\n<Name>zz_test</Name>\n<Value Type="Dim">1</Value>\n</Variable>\n</Variables>'))
        elif c == "G":   # wrapped in <VariableSections> like GetVariables() returns; h = 600 mm
            wrapped = ('<VariableSections xmlns="http://www.cscworld.com/Tedds/VariableSections">'
                       '<VariableSection Id="0">' + set_var(base, "h", 0.6) + '</VariableSection></VariableSections>')
            run(calc, "G_wrapped_h600", wrapped)
        elif c == "H":   # wrapped; per-section inputs: h_{s1}=600mm, M_{pos_s1}=150kNm, V_{s1}=80kN
            x = base
            for n, v in (("h_{s1}", 0.6), ("M_{pos_s1}", 150000), ("V_{s1}", 80000)):
                x = set_var(x, n, v)
            run(calc, "H_wrapped_inputs", '<VariableSections xmlns="http://www.cscworld.com/Tedds/VariableSections">'
                '<VariableSection Id="0">' + x + '</VariableSection></VariableSections>')
        elif c == "D":   # 150 kNm via the input-only variable
            run(calc, "D_M150", set_var(base, "M_{pos_s1}", 150000))
    del calc
    pythoncom.CoUninitialize()
    log("released calculator")


if __name__ == "__main__":
    main()
