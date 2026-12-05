"""ASC-TEDDS runner: runs a *.tedds-job.json (written by ASC-TEDDS.html) through Tekla Tedds.

Usage:
    python tedds_runner.py <job.tedds-job.json> [--only ID,ID,...] [--timeout 90] [--keep-vars] [--no-open]
    python tedds_runner.py          (no job: uses the job beside the tool, else Downloads, else a picker)
Built into "Run TEDDS.exe" with PyInstaller (see _dev\build); the exe uses its own folder.

For each calc it reads the template .ted, overrides the input variables with the job values
(converted to Tedds SI: m, N, N.m, Pa, s), runs the library calc through Tedds.Calculator (COM),
checks that the inputs took effect, then writes <id>.pdf, <id>.ted, a merged calc pack, a summary
spreadsheet, results.json and a run log into "<jobNo> Rev <rev> - TEDDS output" beside the job
file (a new folder each run, never overwritten, with a copy of the job file).

House rule: close Tedds quickly. Every TeddsCalc.exe this script starts is killed at the end,
on error, on timeout and on Ctrl+C. Tedds settings are never changed.

© 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
"""
from __future__ import annotations

import argparse
import atexit
import ctypes
import ctypes.wintypes as wt
import datetime as dt
import json
import math
import os
import re
import subprocess
import sys
import threading
import time
import traceback
from xml.sax.saxutils import escape as xml_escape

import pythoncom
import pywintypes
import win32api
import win32com.client

# the pure, testable part (job contract, mappings, template XML) lives in tedds_job.py
from tedds_job import (KIND_MAPS, RESULT_VARS, STALE_RESULT_VARS, build_overrides,  # noqa: F401
                       read_template, validate_job, wrap)

TEDDS_VERSION = "27.0.1.19"
SHORT_CREDIT = "© 2026 TPS Structures Ltd"
CREDIT = "© 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd."
PROGID = "Tedds.Calculator"
VARS_NS = "http://www.cscworld.com/Tedds/VariableSections"
FROZEN = bool(getattr(sys, "frozen", False))
if FROZEN:                                      # Run TEDDS.exe (PyInstaller): the exe's own folder
    ASC_TEDDS_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:                                           # source: the parent of the runner folder
    ASC_TEDDS_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_TIMEOUT = 90                            # seconds per calc
STARTUP_TIMEOUT = 60                            # seconds to start TeddsCalc.exe

# _CalcUI is the variable "TeddsCalcCommand.exe -ui ..." injects. With _CalcUI = 0 the calc's
# input wizard is not shown and the calc runs straight through (tested: beam, column, wall).
# Values 1, 2, 3 still show the wizard, and with the wizard the RC wall item kept stale summary
# values, so 0 is used. The Finish-clicking watcher stays on as a safety net.
CALC_UI_HIDDEN = int(os.environ.get("ASC_TEDDS_CALCUI", "0"))

# Result/summary variables are removed from the template before a run, so a value that Tedds
# did not recalculate can never be reported (no PASS from the template's stored results).

# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Process tracking and clean-up
# ═════════════════════════════════════════════════════════════════════════════════════════════
OUR_PIDS: set[int] = set()
ABORT = threading.Event()


def teddscalc_pids() -> set[int]:
    try:
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq TeddsCalc.exe", "/FO", "CSV", "/NH"],
                             capture_output=True, text=True, timeout=20,
                             creationflags=0x08000000).stdout
    except Exception:
        return set()
    return {int(m.group(1)) for m in re.finditer(r'^"TeddsCalc\.exe","(\d+)"', out, re.M)}


def kill_pid(pid: int):
    subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True, creationflags=0x08000000)


def kill_ours(reason=""):
    for pid in list(OUR_PIDS):
        kill_pid(pid)
        OUR_PIDS.discard(pid)


atexit.register(kill_ours)


def _ctrl_handler(ctrl_type):
    # Ctrl+C / Ctrl+Break / console closed: kill Tedds at once; the blocked COM call then returns.
    ABORT.set()
    kill_ours()
    return True


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Window watcher: clicks "Finish" on a calc input wizard, records other dialogs,
#  and enforces the per-calc timeout by killing TeddsCalc.exe.
# ═════════════════════════════════════════════════════════════════════════════════════════════
user32 = ctypes.WinDLL("user32", use_last_error=True)
EnumWindowsProc = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
user32.EnumWindows.argtypes = [EnumWindowsProc, wt.LPARAM]
user32.EnumChildWindows.argtypes = [wt.HWND, EnumWindowsProc, wt.LPARAM]
user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
user32.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
user32.GetClassNameW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
user32.IsWindowVisible.argtypes = [wt.HWND]
user32.IsWindowEnabled.argtypes = [wt.HWND]
user32.SendMessageTimeoutW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM, wt.UINT, wt.UINT,
                                       ctypes.POINTER(ctypes.c_size_t)]
BM_CLICK = 0x00F5


def _text(h):
    b = ctypes.create_unicode_buffer(512)
    user32.GetWindowTextW(h, b, 512)
    return b.value


def _cls(h):
    b = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(h, b, 256)
    return b.value


def _children(h):
    out = []

    def cb(c, _):
        out.append(c)
        return True
    user32.EnumChildWindows(h, EnumWindowsProc(cb), 0)
    return out


def _click(h):
    res = ctypes.c_size_t()
    user32.SendMessageTimeoutW(h, BM_CLICK, 0, 0, 0x0002, 3000, ctypes.byref(res))


def dialogs_of(pids):
    found = []

    def cb(h, _):
        pid = wt.DWORD()
        user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
        if pid.value in pids and user32.IsWindowVisible(h) and _cls(h) == "#32770":
            found.append(h)
        return True
    user32.EnumWindows(EnumWindowsProc(cb), 0)
    return found


class Watcher(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True)
        self.lock = threading.Lock()
        self.deadline = None
        self.timed_out = False
        self.events: list[str] = []
        self.stop = threading.Event()

    def arm(self, seconds):
        with self.lock:
            self.deadline = time.time() + seconds
            self.timed_out = False
            self.events = []

    def disarm(self):
        with self.lock:
            self.deadline = None

    def run(self):
        seen_other = {}
        while not self.stop.is_set():
            time.sleep(0.3)
            pids = set(OUR_PIDS)
            if not pids:
                continue
            try:
                for h in dialogs_of(pids):
                    title = _text(h)
                    kids = _children(h)
                    finish = [c for c in kids if _text(c) == "Finish" and user32.IsWindowVisible(c)
                              and user32.IsWindowEnabled(c)]
                    if finish:
                        _click(finish[0])
                        self.events.append(f"input wizard '{title}' auto-finished")
                        continue
                    # Any other dialog: record its text; a plain OK message box is dismissed.
                    texts = [t for t in (_text(c) for c in kids if _cls(c) == "Static") if t.strip()]
                    key = (h, title)
                    if key not in seen_other:
                        seen_other[key] = time.time()
                        self.events.append(f"dialog '{title}': {' | '.join(texts)[:300]}")
                    buttons = [c for c in kids if _cls(c) == "Button" and user32.IsWindowVisible(c)]
                    labels = [_text(c).replace("&", "") for c in buttons]
                    if labels == ["OK"] and time.time() - seen_other[key] > 1.0:
                        _click(buttons[0])
            except Exception as e:                       # never let the watcher die
                self.events.append(f"watcher error: {e}")
            with self.lock:
                if self.deadline and time.time() > self.deadline:
                    self.timed_out = True
                    self.deadline = None
                    kill_ours()


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Tedds calculator session
# ═════════════════════════════════════════════════════════════════════════════════════════════
class CalcEvents:
    errors: list[str]

    def OnCalculatingError(self, errorType, errorCode, context, message, expression, options, status=None):
        try:
            self.errors.append(f"Tedds error {errorCode}: {message} [{expression}]")
        except AttributeError:
            pass
        return -1          # Aborted: the COM call raises instead of showing the modal error dialog

    def OnUndefinedVariable(self, name, value=None):
        return ""


class Tedds:
    def __init__(self, watcher: Watcher):
        self.watcher = watcher
        self.calc = None

    def start(self):
        before = teddscalc_pids()
        self.watcher.arm(STARTUP_TIMEOUT)
        try:
            calc = win32com.client.DispatchWithEvents(PROGID, CalcEvents)
        finally:
            self.watcher.disarm()
        new = teddscalc_pids() - before
        try:
            hwnd = int(calc.WindowHandle)
            if hwnd:
                pid = wt.DWORD()
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                if pid.value:
                    new.add(pid.value)
        except Exception:
            pass
        if not new:
            log("  ! could not identify the TeddsCalc.exe process; it will not be force-closed")
        OUR_PIDS.update(new)
        calc.errors = []
        calc.CalculatingErrorEvents = True
        calc.UndefinedVariableEvents = True
        self.calc = calc

    def close(self):
        self.calc = None
        try:
            pythoncom.CoFreeUnusedLibraries()
        except Exception:
            pass
        kill_ours()

    def restart(self):
        self.close()
        self.start()


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Template / XML helpers
# ═════════════════════════════════════════════════════════════════════════════════════════════

def as_float(cv):
    try:
        return float(cv.ToDouble())
    except Exception:
        return None


def as_str(cv):
    try:
        return str(cv.ToString()).strip().strip('"')
    except Exception:
        return None


def verify_inputs(f, expected):
    """Read each override back. Returns list of mismatch messages."""
    bad = []
    for var, want in expected.items():
        try:
            if not f.VarExists(var):
                bad.append(f"{var} missing after calc")
                continue
            cv = f.GetVar(var)
            if isinstance(want, str):
                got = as_str(cv)
                if got != want.strip('"'):
                    bad.append(f"{var}: sent {want}, Tedds used {got}")
            else:
                got = as_float(cv)
                if got is None or not math.isclose(got, float(want), rel_tol=1e-6, abs_tol=1e-9):
                    bad.append(f"{var}: sent {want:g}, Tedds used {got}")
        except pywintypes.com_error as e:
            bad.append(f"{var}: read-back failed ({e.strerror})")
    return bad


def beam_area_check(f, inp):
    """Provided steel areas must equal the job's bars (catches library default / extra bars)."""
    bad = []
    a = lambda bars: sum(b.get("n", 0) * math.pi * b.get("dia", 0) ** 2 / 4 for b in bars) / 1e6
    for var, want in (("A_{s,prov_t_s1}", a([inp["top1"], inp.get("top2", {})])),
                      ("A_{s,prov_b_s1}", a([inp["bot1"], inp.get("bot2", {})]))):
        if f.VarExists(var):
            got = as_float(f.GetVar(var))
            if got is None or not math.isclose(got, want, rel_tol=1e-4):
                bad.append(f"{var}: expected {want*1e6:.0f} mm2 from the job bars, Tedds has "
                           f"{(got or 0)*1e6:.0f} mm2")
    return bad


def first_var(f, names, conv):
    for n in names:
        try:
            if f.VarExists(n):
                v = conv(f.GetVar(n))
                if v not in (None, ""):
                    return v
        except pywintypes.com_error:
            pass
    return None


def summary_table(f, n_max=12):
    """'Moment capacity (y) 0.72 PASS; ...' from the calc's design-summary rows (_TableSubsN)."""
    rows = []
    for k in range(1, n_max + 1):
        try:
            if not f.VarExists(f"_TableSubs{k}"):
                continue
            parts = [p.strip() for p in (as_str(f.GetVar(f"_TableSubs{k}")) or "").split("@")]
        except pywintypes.com_error:
            continue
        parts = [p for p in parts if p]
        if len(parts) >= 3 and parts[-1].upper() in ("PASS", "FAIL"):
            rows.append(f"{parts[0]} {parts[-2]} {parts[-1].upper()}")
        elif parts:
            rows.append(" ".join(parts))
    return "; ".join(rows)


def make_ted(template_txt, variables_xml, rtf, meta):
    inner = re.search(r"<Variables>.*?</Variables>", variables_xml, re.S)
    if not inner:
        raise ValueError("GetVariables() returned no <Variables>")
    txt = re.sub(r"(<VariableSections>\s*<VariableSection[^>]*>\s*)<Variables>.*?</Variables>",
                 lambda m: m.group(1) + inner.group(0), template_txt, count=1, flags=re.S)
    safe_rtf = rtf.replace("]]>", "]]]]><![CDATA[>")
    txt = re.sub(r"(<OutputItem type=\"RTF\">\s*<Data type=\"RTF\">\s*<Text><!\[CDATA\[).*?(\]\]></Text>)",
                 lambda m: m.group(1) + safe_rtf + m.group(2), txt, count=1, flags=re.S)
    if meta.get("date"):
        try:
            d = dt.date.fromisoformat(meta["date"]).strftime("%d/%m/%Y")
            txt = re.sub(r"(<Name>CalcDate</Name>\s*<Value>).*?(</Value>)", lambda m: m.group(1) + d + m.group(2),
                         txt, count=1, flags=re.S)
        except ValueError:
            pass
    if meta.get("calcBy"):
        txt = re.sub(r"(<Name>CalcsBy</Name>\s*<Value>).*?(</Value>)",
                     lambda m: m.group(1) + xml_escape(meta["calcBy"]) + m.group(2), txt, count=1, flags=re.S)
    return txt


def safe_name(s):
    return re.sub(r'[<>:"/\\|?*]', "_", s).strip() or "calc"


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Main
# ═════════════════════════════════════════════════════════════════════════════════════════════
LOG_LINES: list[str] = []
LOG_FILE = None                                  # set once the output folder exists


def log(*a):
    line = " ".join(str(x) for x in a)
    try:
        print(line, flush=True)
    except Exception:
        pass
    LOG_LINES.append(line)
    if LOG_FILE:
        try:
            with open(LOG_FILE, "a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            pass


def log_detail(text):
    """Technical detail (tracebacks): log file only, never the screen."""
    LOG_LINES.append(text.rstrip())
    if LOG_FILE:
        try:
            with open(LOG_FILE, "a", encoding="utf-8") as fh:
                fh.write(text.rstrip() + "\n")
        except OSError:
            pass


def start_log_file(path):
    global LOG_FILE
    LOG_FILE = path
    try:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(LOG_LINES) + ("\n" if LOG_LINES else ""))
    except OSError:
        LOG_FILE = None


def banner():
    """One short, dim line (VT dim if the console supports it)."""
    text = f"ASC-TEDDS · {SHORT_CREDIT}"
    dim = False
    try:
        k32 = ctypes.windll.kernel32
        h = k32.GetStdHandle(-11)
        mode = wt.DWORD()
        if k32.GetConsoleMode(h, ctypes.byref(mode)):
            dim = bool(k32.SetConsoleMode(h, mode.value | 0x0004))
    except Exception:
        pass
    try:
        esc = chr(27)
        print((esc + "[2m" + text + esc + "[0m" if dim else text) + "\n", flush=True)
    except Exception:
        pass
    LOG_LINES.append(text)


def ask(prompt, default=""):
    try:
        ans = input(prompt)
    except EOFError:
        return default
    # piped input can start with a byte-order mark or other junk: keep from the first letter/digit
    ans = re.sub(r"^[^0-9A-Za-z]+", "", ans.strip())
    return ans or default


def downloads_dir():
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders") as k:
            p = winreg.QueryValueEx(k, "{374DE290-123F-4565-9164-39C4925E467B}")[0]
            if os.path.isdir(p):
                return p
    except OSError:
        pass
    return os.path.join(os.path.expanduser("~"), "Downloads")


def job_files(folder):
    try:
        names = [n for n in os.listdir(folder) if n.lower().endswith(".tedds-job.json")]
    except OSError:
        return []
    paths = [os.path.join(folder, n) for n in names if os.path.isfile(os.path.join(folder, n))]
    return sorted(paths, key=os.path.getmtime, reverse=True)


def pick_job_file(initialdir):
    import tkinter as tk
    from tkinter import filedialog
    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    p = filedialog.askopenfilename(title="Choose a TEDDS job file", initialdir=initialdir,
                                   filetypes=[("TEDDS job", "*.tedds-job.json"), ("All files", "*.*")])
    root.destroy()
    return p


def choose_job():
    """Double-click (no job given): job in the tool's own folder, else newest in Downloads, else picker."""
    here = ASC_TEDDS_DIR
    jobs = job_files(here)
    if len(jobs) == 1:
        name = os.path.basename(jobs[0])
        if ask(f"Run {name}? [Y/n] ", "y").lower().startswith("y"):
            return jobs[0]
    elif len(jobs) > 1:
        log("Job files in this folder (newest first):")
        for k, p in enumerate(jobs, 1):
            when = dt.datetime.fromtimestamp(os.path.getmtime(p)).strftime("%d/%m/%Y %H:%M")
            log(f"  {k}. {os.path.basename(p)}   ({when})")
        ans = ask(f"Which one? [1-{len(jobs)}, Enter = 1, 0 = browse] ", "1")
        if ans.isdigit() and 1 <= int(ans) <= len(jobs):
            return jobs[int(ans) - 1]
    else:
        dl = job_files(downloads_dir())
        if dl:
            name = os.path.basename(dl[0])
            if ask(f"Use {name} from Downloads? It will be copied here first. [Y/n] ", "y").lower().startswith("y"):
                import shutil
                dest = os.path.join(here, name)
                shutil.copy2(dl[0], dest)
                log(f"Copied to {dest}")
                return dest
    return pick_job_file(here)


def unique_dir(base):
    p, k = base, 2
    while os.path.exists(p):
        p = f"{base} ({k})"
        k += 1
    return p


def open_folder(path):
    try:
        os.startfile(path)
    except OSError:
        pass


# ── summary spreadsheet ───────────────────────────────────────────────────────────────────────
def _bars(b):
    return f"{b['n']}H{b['dia']:g}" if b and b.get("n") else ""


def describe(c):
    """(Section, Design forces) text for the summary, in app units."""
    i = c.get("inputs", {})
    k = c.get("kind")
    try:
        if k == "beam":
            top = " + ".join(x for x in (_bars(i.get("top1")), _bars(i.get("top2"))) if x)
            bot = " + ".join(x for x in (_bars(i.get("bot1")), _bars(i.get("bot2"))) if x)
            ln = i.get("links", {})
            sec = (f"{i['b']:g}x{i['h']:g} {i['conc']}; T {top}; B {bot}; "
                   f"links {ln.get('legs', 2)}L H{ln.get('dia', 0):g}@{ln.get('s', 0):g}; cover {i['cover']:g}")
            frc = (f"M+ {i['MEdPos']:.1f} kNm; M- {i['MEdNeg']:.1f} kNm; V {i['VEd']:.1f} kN; "
                   f"QP M+ {i['MQPpos']:.1f} / M- {i['MQPneg']:.1f} kNm")
        elif k == "column":
            nbar = 2 * i["nb"] + 2 * i["nh"] - 4
            sec = (f"{i['b']:g}x{i['h']:g} {i['conc']}; {nbar}H{i['dia']:g} ({i['nb']}x{i['nh']}); "
                   f"links H{i['linkDia']:g}@{i.get('linkS', 0):g}; L {i['L']:g} m; cover {i['cover']:g}")
            frc = (f"N {i['NEd']:.0f} kN; My {i['MyTop']:.1f}/{i['MyBot']:.1f} kNm; "
                   f"Mz {i['MzTop']:.1f}/{i['MzBot']:.1f} kNm")
        elif k == "wall":
            sec = (f"{i['t']:g} thk {i['conc']}; V H{i['vDia']:g}@{i['vS']:g} EF; H H{i['hDia']:g}@{i['hS']:g} EF; "
                   f"L {i['L']:g} m; cover {i['cover']:g}")
            frc = f"N {i['NEd']:.0f} kN/m; M {i['MTop']:.1f}/{i['MBot']:.1f} kNm/m"
        else:
            sec, frc = "", ""
    except (KeyError, TypeError, ValueError):
        sec, frc = "", ""
    return sec, frc


def write_summary_xlsx(path, job, results):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    meta = job.get("meta", {})
    by_id = {c.get("id"): c for c in job.get("calcs", [])}
    green = PatternFill("solid", fgColor="C6EFCE")
    red = PatternFill("solid", fgColor="FFC7CE")
    head = PatternFill("solid", fgColor="1F3864")
    hfont = Font(bold=True, color="FFFFFF")
    thin = Side(style="thin", color="BFBFBF")
    box = Border(left=thin, right=thin, top=thin, bottom=thin)
    wrap = Alignment(wrap_text=True, vertical="top")

    def fill_for(status):
        return green if status == "PASS" else red if status in ("FAIL", "ERROR") else None

    def header_block(ws, title, ncols):
        ws["A1"] = title
        ws["A1"].font = Font(bold=True, size=14)
        rows = [("Job", f"{meta.get('jobNo', '')}  {meta.get('title', '')}".strip()),
                ("Ref", meta.get("ref", "")), ("Revision", meta.get("revision", "")),
                ("Date", meta.get("date", "")), ("Calcs by", meta.get("calcBy", "")),
                ("Checked by", meta.get("checkedBy", "")), ("Notes", meta.get("notes", ""))]
        r = 2
        for k, v in rows:
            if v:
                ws.cell(r, 1, k).font = Font(bold=True)
                ws.cell(r, 2, v)
                r += 1
        return r + 1

    def table(ws, r, cols, rows, widths, status_col):
        for j, h in enumerate(cols, 1):
            c = ws.cell(r, j, h)
            c.fill, c.font, c.border, c.alignment = head, hfont, box, wrap
        ws.freeze_panes = ws.cell(r + 1, 1)
        for row in rows:
            r += 1
            for j, v in enumerate(row, 1):
                c = ws.cell(r, j, v)
                c.border, c.alignment = box, wrap
            f = fill_for(row[status_col])
            if f:
                ws.cell(r, status_col + 1).fill = f
        for j, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(j)].width = w
        ws.oddFooter.left.text = SHORT_CREDIT
        ws.oddFooter.left.size = 7
        ws.oddFooter.right.text = "Page &P of &N"
        ws.oddFooter.right.size = 7
        ws.page_setup.orientation = "landscape"
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.print_title_rows = None

    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    r = header_block(ws, "ASC-TEDDS summary", 11)
    rows = []
    for res in results:
        c = by_id.get(res["id"], {})
        sec, frc = describe(c)
        files = ", ".join(x for x in (res.get("pdf"), res.get("ted")) if x)
        msg = res.get("message") or ""
        if res.get("error"):
            msg = f"{res['error']}" + (f" | {msg}" if msg else "")
        rows.append([res["id"], (res.get("kind") or "").title(), res.get("template"), c.get("governing", ""),
                     ", ".join(res.get("covers") or []), sec, frc, res["status"],
                     res.get("utilisation"), msg, files])
    cols = ["Calc", "Type", "Template", "Governing", "Members covered", "Section", "Design forces",
            "Result", "Utilisation", "TEDDS message", "File"]
    table(ws, r, cols, rows, [12, 8, 22, 12, 22, 40, 36, 9, 11, 60, 22], status_col=7)
    for row in ws.iter_rows(min_row=r + 1, max_row=r + len(rows), min_col=9, max_col=9):
        for cell in row:
            cell.number_format = "0.000"

    ws2 = wb.create_sheet("Elements")
    r2 = header_block(ws2, "ASC-TEDDS elements", 6)
    rows2 = []
    for res in results:
        c = by_id.get(res["id"], {})
        for el in (res.get("covers") or [c.get("name", res["id"])]):
            rows2.append([el, (res.get("kind") or "").title(), res["id"], c.get("governing", ""),
                          res["status"], res.get("utilisation")])
    table(ws2, r2, ["Element", "Type", "Calc", "Governing", "Result", "Utilisation"], rows2,
          [16, 8, 14, 14, 9, 11], status_col=4)
    for row in ws2.iter_rows(min_row=r2 + 1, max_row=r2 + len(rows2), min_col=6, max_col=6):
        for cell in row:
            cell.number_format = "0.000"
    wb.properties.creator = "ASC-TEDDS"
    wb.properties.title = f"ASC-TEDDS summary {meta.get('jobNo', '')}".strip()
    wb.save(path)
    _set_company(path, "TPS Structures Ltd")


def _set_company(path, company):
    """openpyxl always writes a blank docProps/app.xml; add <Company> to it."""
    import shutil, tempfile, zipfile
    tmp = path + ".tmp"
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "docProps/app.xml" and b"<Company>" not in data:
                data = data.replace(b"</Properties>", f"<Company>{xml_escape(company)}</Company></Properties>".encode())
            zout.writestr(item, data)
    shutil.move(tmp, path)


def run_one(tedds: Tedds, watcher: Watcher, c, tdir, outdir, meta, timeout, keep_vars):
    t0 = time.time()
    rec = {"id": c.get("id"), "kind": c.get("kind"), "covers": c.get("covers", []), "template": c.get("template"),
           "status": "ERROR", "utilisation": None, "message": "", "ted": None, "pdf": None, "error": None,
           "seconds": 0.0}
    fname = safe_name(c.get("id", "calc"))
    try:
        tpath = os.path.join(tdir, c["template"])
        if not os.path.isfile(tpath):
            raise ValueError(f"Template missing: '{c['template']}' is not in the TEDDS Templates folder")
        ttxt, lib, item, block = read_template(tpath)
        values, notes = build_overrides(c, block)
        for var, v in values.items():
            if not block.has(var):
                raise ValueError(f"template '{c['template']}' has no variable {var} (mapping needs fixing)")
            block.set(var, v)
        block.strip_results()
        if block.has("_CalcUI"):
            block.set("_CalcUI", CALC_UI_HIDDEN)
        else:
            block.add("_CalcUI", CALC_UI_HIDDEN)

        calc = tedds.calc
        calc.errors = []
        watcher.arm(timeout)
        try:
            calc.InitializeCalc(lib, item, wrap(block, VARS_NS))
        except pywintypes.com_error as e:
            watcher.disarm()
            if ABORT.is_set():
                raise RuntimeError("cancelled (Ctrl+C)")
            if watcher.timed_out:
                raise TimeoutError(f"no result after {timeout} s; Tedds was closed")
            errs = "; ".join(calc.errors) or (e.excepinfo[2] if e.excepinfo and e.excepinfo[2] else str(e))
            raise RuntimeError(f"Tedds calc failed: {errs}")
        watcher.disarm()
        if calc.Status != 1:
            raise RuntimeError(f"Tedds status {calc.Status} (not OK)")

        f = calc.Functions
        problems = verify_inputs(f, {k: v for k, v in values.items()})
        if c["kind"] == "beam":
            problems += beam_area_check(f, c["inputs"])
        if keep_vars:
            open(os.path.join(outdir, fname + "_variables.xml"), "w", encoding="utf-8").write(calc.GetVariables())

        rv = RESULT_VARS[c["kind"]]
        result = (first_var(f, rv["result"], as_str) or "").upper()
        util = first_var(f, rv["util"], as_float)
        msg = first_var(f, rv["msg"], as_str) or ""
        if c["kind"] != "beam":
            table = summary_table(f)
            msg = f"{msg.rstrip(' -')} | {table}" if msg and table else (msg or table)

        # outputs
        pdf = calc.GetOutput(2).encode("utf-16-le", "surrogatepass")
        if not pdf.startswith(b"%PDF-"):
            raise RuntimeError("Tedds returned no PDF")
        open(os.path.join(outdir, fname + ".pdf"), "wb").write(pdf)
        rec["pdf"] = fname + ".pdf"
        ted = make_ted(ttxt, calc.GetVariables(), calc.GetOutput(1), meta)
        open(os.path.join(outdir, fname + ".ted"), "w", encoding="utf-8").write(ted)
        rec["ted"] = fname + ".ted"

        rec["utilisation"] = round(util, 4) if util is not None else None
        extra = [e for e in watcher.events if not e.startswith("input wizard")]
        if problems:
            rec["status"] = "ERROR"
            rec["error"] = "Inputs not applied by Tedds: " + "; ".join(problems)
            rec["message"] = msg
        else:
            rec["status"] = "PASS" if result.startswith("PASS") else "FAIL" if result.startswith("FAIL") else "ERROR"
            rec["message"] = msg
            if rec["status"] == "ERROR":
                rec["error"] = f"no PASS/FAIL result from Tedds (got '{result}')"
        if notes or extra:
            rec["message"] = "; ".join([m for m in [rec["message"]] + notes + extra if m])
    except Exception as e:
        watcher.disarm()
        rec["status"] = "ERROR"
        if isinstance(e, (ValueError, RuntimeError, TimeoutError, KeyError)):
            rec["error"] = str(e) or e.__class__.__name__
        else:
            rec["error"] = f"unexpected error ({e.__class__.__name__}); details in the log file"
        log_detail(f"{c.get('id')}: {rec['error']}\n" + traceback.format_exc())
    rec["seconds"] = round(time.time() - t0, 1)
    return rec


def merge_pdfs(paths, out):
    try:
        from pypdf import PdfWriter
    except ImportError:
        return "pypdf not installed (pip install --user pypdf); calc pack not made"
    w = PdfWriter()
    for p in paths:
        w.append(p)
    with open(out, "wb") as fh:
        w.write(fh)
    w.close()
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(description="Run an ASC-TEDDS job through Tekla Tedds")
    ap.add_argument("job", nargs="?", help="*.tedds-job.json (omit: look in this folder, then Downloads, then browse)")
    ap.add_argument("--only", help="comma-separated calc ids to run")
    ap.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT, help="seconds per calc (default 90)")
    ap.add_argument("--keep-vars", action="store_true", help="also save each calc's Tedds variables XML")
    ap.add_argument("--no-open", action="store_true", help="don't open the output folder at the end")
    a = ap.parse_args(argv)

    banner()
    job_path = a.job or choose_job()
    if not job_path:
        log("No job file chosen.")
        return 2
    job_path = os.path.abspath(job_path)
    try:
        job = json.load(open(job_path, encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        log(f"This isn't an ASC-TEDDS job file: {job_path}")
        log("Export the job from ASC-TEDDS.html (Export job) and run that file.")
        log_detail(f"job file rejected: {e!r}")
        return 2
    problems = validate_job(job)                # rule 18: versioned contract, checked before any run
    if problems:
        log(f"The job file does not meet the ASC-TEDDS job contract: {job_path}")
        for p in problems[:20]:
            log("  - " + p)
        log("Nothing was run. Fix the inputs in ASC-TEDDS.html and export the job again.")
        log_detail("job contract problems: " + "; ".join(problems))
        return 2
    meta = job.get("meta", {}) or {}
    calcs = job.get("calcs", []) or []
    if a.only:
        want = [s.strip() for s in a.only.split(",") if s.strip()]
        missing = [w for w in want if w not in {c.get("id") for c in calcs}]
        if missing:
            log(f"Unknown id(s): {', '.join(missing)}")
        calcs = [c for c in calcs if c.get("id") in want]
    if not calcs:
        log("The job file has no calcs to run.")
        return 2

    # templates: "TEDDS Templates" next to the tool (job templateDir if it is absolute / exists)
    tdir = job.get("templateDir") or "TEDDS Templates"
    if not os.path.isabs(tdir):
        tdir = os.path.join(ASC_TEDDS_DIR, tdir)
    if not os.path.isdir(tdir):
        tdir = os.path.join(ASC_TEDDS_DIR, "TEDDS Templates")
    missing_t = sorted({c.get("template") for c in calcs if not os.path.isfile(os.path.join(tdir, c.get("template") or ""))})

    # output: "<jobNo> Rev <revision> - TEDDS output" beside the job, never overwritten
    base = os.path.basename(job_path)
    stem = base[: -len(".tedds-job.json")] if base.lower().endswith(".tedds-job.json") else os.path.splitext(base)[0]
    if meta.get("jobNo"):
        label = safe_name(f"{meta['jobNo']} Rev {meta['revision']}" if meta.get("revision") else str(meta["jobNo"]))
    else:
        label = safe_name(stem)
    outdir = unique_dir(os.path.join(os.path.dirname(job_path), f"{label} - TEDDS output"))
    os.makedirs(outdir)
    start_log_file(os.path.join(outdir, "run log.txt"))
    try:
        import shutil
        shutil.copy2(job_path, os.path.join(outdir, base))
    except OSError as e:
        log_detail(f"could not copy job file: {e!r}")
    outputs = job.get("outputs", {"ted": True, "pdf": True, "combinedPdf": True})

    log(f"Job:       {base}  ({len(calcs)} calc(s))")
    log(f"Templates: {tdir}")
    log(f"Output:    {outdir}\n")
    for t in missing_t:
        log(f"! Template missing: '{t}' is not in the TEDDS Templates folder. Those calcs will show ERROR.")
    if missing_t:
        log("")

    win32api.SetConsoleCtrlHandler(_ctrl_handler, True)
    pythoncom.CoInitialize()
    watcher = Watcher()
    watcher.start()
    tedds = Tedds(watcher)
    results = []
    t_all = time.time()
    tedds_ok = True
    try:
        log("Starting Tedds calculator ...")
        try:
            tedds.start()
        except Exception:
            tedds_ok = False
            log_detail("Tedds.Calculator could not be created:\n" + traceback.format_exc())
            log("\nTekla Tedds 2025 doesn't seem to be installed or licensed on this PC.")
            log("Install Tekla Tedds 2025, open it once to check the licence, then try again.")
        if tedds_ok:
            log(f"  ready ({time.time() - t_all:.1f} s)\n")
            for n, c in enumerate(calcs, 1):
                if ABORT.is_set():
                    break
                log(f"[{n}/{len(calcs)}] {c.get('id')}  ({c.get('kind')}, {c.get('template')})")
                if tedds.calc is None:
                    tedds.start()
                rec = run_one(tedds, watcher, c, tdir, outdir, meta, a.timeout, a.keep_vars)
                results.append(rec)
                u = f"util {rec['utilisation']:.3f}" if rec["utilisation"] is not None else "util -"
                log(f"      {rec['status']:5}  {u}  {rec['seconds']:.1f} s  {rec['message']}")
                if rec["error"]:
                    log(f"      ! {rec['error']}")
                for ev in watcher.events:
                    log(f"      . {ev}")
                # a dead or hung Tedds is replaced before the next calc
                if rec["status"] == "ERROR" and (watcher.timed_out or "Tedds calc failed" in (rec["error"] or "")
                                                 or "RPC" in (rec["error"] or "")) and not ABORT.is_set():
                    tedds.close()      # a fresh Tedds is started for the next calc, if any
    except Exception as e:
        log(f"\n! Batch stopped: {e.__class__.__name__}; details in the log file")
        log_detail(traceback.format_exc())
    finally:
        watcher.stop.set()
        tedds.close()
        try:
            pythoncom.CoUninitialize()
        except Exception:
            pass

    done_ids = {r["id"] for r in results}
    for c in calcs:
        if c.get("id") not in done_ids:
            results.append({"id": c.get("id"), "kind": c.get("kind"), "covers": c.get("covers", []),
                            "template": c.get("template"), "status": "ERROR", "utilisation": None, "message": "",
                            "ted": None, "pdf": None,
                            "error": "not run (Tedds not available)" if not tedds_ok
                            else "not run (batch cancelled or Tedds failed)",
                            "seconds": 0.0})

    pack_note = None
    pdfs = [os.path.join(outdir, r["pdf"]) for r in results if r.get("pdf")]
    if outputs.get("combinedPdf", True) and pdfs:
        pack = f"{safe_name(meta.get('jobNo') or stem)} - Calc pack.pdf"
        try:
            pack_note = merge_pdfs(pdfs, os.path.join(outdir, pack))
            if not pack_note:
                log(f"\nCalc pack: {pack} ({len(pdfs)} calcs)")
        except Exception as e:
            pack_note = f"calc pack not made ({e.__class__.__name__})"
            log_detail(traceback.format_exc())
        if pack_note:
            log(f"\n! {pack_note}")
    # honour output switches (files are needed during the run for the pack, so tidy afterwards)
    for r in results:
        for key, flag in (("pdf", "pdf"), ("ted", "ted")):
            if r.get(key) and not outputs.get(flag, True):
                try:
                    os.remove(os.path.join(outdir, r[key]))
                except OSError:
                    pass
                r[key] = None

    summary = {"finished": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
               "teddsVersion": TEDDS_VERSION, "job": base, "credit": CREDIT, "calcs": results}
    if pack_note:
        summary["note"] = pack_note
    with open(os.path.join(outdir, "results.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2, ensure_ascii=False)

    xlsx = f"{safe_name(meta.get('jobNo') or stem)} - TEDDS summary.xlsx"
    try:
        write_summary_xlsx(os.path.join(outdir, xlsx), job, results)
        log(f"Summary:   {xlsx}")
    except Exception as e:
        log(f"! Summary spreadsheet not made ({e.__class__.__name__}); details in the log file")
        log_detail(traceback.format_exc())

    left = teddscalc_pids() & OUR_PIDS
    for pid in left:
        kill_pid(pid)
    counts = {s: sum(r["status"] == s for r in results) for s in ("PASS", "FAIL", "ERROR")}
    log(f"\nDone in {time.time() - t_all:.0f} s:  {counts['PASS']} PASS, {counts['FAIL']} FAIL, {counts['ERROR']} ERROR")
    log(f"Output folder: {outdir}")
    if not a.no_open:
        open_folder(outdir)
    if not tedds_ok:
        return 3
    return 0 if counts["ERROR"] == 0 else 1


def entry():
    rc = 1
    try:
        rc = main()
    except SystemExit as e:                       # argparse --help / bad arguments
        rc = e.code if isinstance(e.code, int) else 2
    except BaseException:
        log("\nSomething went wrong and the run stopped. Details are in the log file.")
        detail = traceback.format_exc()
        log_detail(detail)
        if not LOG_FILE:
            try:
                p = os.path.join(os.environ.get("TEMP", "."), "ASC-TEDDS run log.txt")
                with open(p, "w", encoding="utf-8") as fh:
                    fh.write("\n".join(LOG_LINES) + "\n")
                print(f"Log file: {p}")
            except OSError:
                pass
    finally:
        kill_ours()
    if FROZEN:
        ask("\nPress Enter to close ... ")
    return rc


if __name__ == "__main__":
    sys.exit(entry())
