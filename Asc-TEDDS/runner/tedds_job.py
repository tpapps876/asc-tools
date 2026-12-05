"""ASC-TEDDS job model: the pure part of the runner (no COM, no Windows), so it can be tested anywhere.

- the job contract (versioned, rule 18): validate_job() checks a job file against
  data/contracts/tedds-job.v1.json before anything runs (rule 12: fail early);
- input mappings: app units -> Tedds variables in SI;
- VarBlock: the template's <Variables> edited as XML data, not as text (rule 17).

© 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
"""
from __future__ import annotations

import json
import os
import re
import sys
import xml.etree.ElementTree as ET

FROZEN = bool(getattr(sys, "frozen", False))
# data/ lives at the repo root; Run TEDDS.exe carries a copy (build.bat --add-data).
DATA_DIR = os.path.join(sys._MEIPASS, "data") if FROZEN else \
    os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data"))
_DATA_CACHE: dict = {}


def data_file(name):
    """Read data/<name>.json once per change (rule 19: reloads when the file's mtime changes)."""
    path = os.path.join(DATA_DIR, *name.split("/")) + ".json"
    mt = os.path.getmtime(path)
    hit = _DATA_CACHE.get(path)
    if not hit or hit[0] != mt:
        with open(path, encoding="utf-8") as fh:
            _DATA_CACHE[path] = (mt, json.load(fh))
    return _DATA_CACHE[path][1]


def data_value(name, *keys):
    v = data_file(name)
    for k in keys:
        v = v[k]                                 # KeyError if missing: never a guessed default
    return v


def qp(i, g_key, q_key):
    """Quasi-permanent action G + psi2 Q (EN 1990 6.5.3(2c), eq 6.16b), psi2 from data/ by load category."""
    psi2 = data_value("codes/en1990_uk", "psi2", i["qCategory"])
    return float(i[g_key]) + float(psi2) * float(i[q_key])


STALE_RESULT_VARS = re.compile(r"^(_CalcResult.*|_Result.*|_Utilisation|_Preview\d+.*|_TableSubs\d+.*|"
                               r"_TabOutput\d+|_TabShearOutput\d+|UF|UF_\{.*|_URAxialLoad.*|_SectionStatus.*|"
                               r"_SectionU_.*|_Zone\d+.*(Chk|U)_.*|_ZUSpanMax|_SpanCheckOA)$")


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  INPUT MAPPINGS  (app units -> Tedds variable, SI base units)
#  Each entry: Tedds variable name -> function(inputs) returning the SI value.
#  Strings are written with quotes, exactly as Tedds stores them ("C32/40").
#  Every mapped variable is read back after the calc and compared (see verify_inputs).
#  Edit here if a template changes.
# ═════════════════════════════════════════════════════════════════════════════════════════════
def mm(v):            # mm -> m
    return float(v) / 1000.0


def kn(v):            # kN (or kN/m) -> N (or N/m)
    return float(v) * 1000.0


def knm(v):           # kNm (or kNm/m) -> N.m (or N.m/m)
    return float(v) * 1000.0


def mpa(v):           # N/mm2 -> Pa
    return float(v) * 1e6


def qstr(v):          # Tedds string literal
    return '"' + str(v) + '"'


def fire_s(i):        # fire period, minutes -> seconds (required: no default fire period)
    return float(i["fireMins"]) * 60.0


COMMON = {
    "f_{yk}": lambda i: mpa(i["fyk"]),
}

BEAM_MAP = {
    **COMMON,
    "b_{s1}": lambda i: mm(i["b"]),
    "h_{s1}": lambda i: mm(i["h"]),
    "c_{nom_t}": lambda i: mm(i["cover"]),
    "c_{nom_b}": lambda i: mm(i["cover"]),
    "c_{nom_s}": lambda i: mm(i["cover"]),
    "_ConcreteClass": lambda i: qstr(i["conc"]),
    "_ConcreteClassMain": lambda i: qstr(i["conc"]),
    "h_{agg}": lambda i: mm(i["aggSize"]),
    "w_{k}": lambda i: mm(i["wk"]),                       # crack width limit
    "R": fire_s,
    "M_{pos_s1}": lambda i: knm(i["MEdPos"]),
    "M_{neg_s1}": lambda i: knm(i["MEdNeg"]),
    "V_{s1}": lambda i: kn(i["VEd"]),
    "V_{Ed,max_s1}": lambda i: kn(i["VEd"]),               # max shear at support (strut check)
    "M_{pos_QP_s1}": lambda i: knm(i["MQPpos"]),
    "M_{neg_QP_s1}": lambda i: knm(i["MQPneg"]),
    # top / bottom main bars (layer 1)
    "N_{s1_t_L1}": lambda i: i["top1"]["n"],
    "\\66_{s1_t_L1}": lambda i: mm(i["top1"]["dia"]),
    "N_{s1_b_L1}": lambda i: i["bot1"]["n"],
    "\\66_{s1_b_L1}": lambda i: mm(i["bot1"]["dia"]),
    # links
    "N_{s1_v}": lambda i: i["links"]["legs"],
    "\\66_{s1_v}": lambda i: mm(i["links"]["dia"]),
    "s_{s1_v}": lambda i: mm(i["links"]["s"]),
}
# 2nd layers: only applied when the template has them (2T / 2B templates).
BEAM_MAP_L2_TOP = {
    "N_{s1_tL}": lambda i: 2 if i.get("top2", {}).get("n", 0) > 0 else 1,
    "N_{s1_t_L2}": lambda i: i["top2"]["n"] if i["top2"]["n"] > 0 else 2,
    "\\66_{s1_t_L2}": lambda i: mm(i["top2"]["dia"]) if i["top2"]["n"] > 0 else mm(i["top1"]["dia"]),
}
BEAM_MAP_L2_BOT = {
    "N_{s1_bL}": lambda i: 2 if i.get("bot2", {}).get("n", 0) > 0 else 1,
    "N_{s1_b_L2}": lambda i: i["bot2"]["n"] if i["bot2"]["n"] > 0 else 2,
    "\\66_{s1_b_L2}": lambda i: mm(i["bot2"]["dia"]) if i["bot2"]["n"] > 0 else mm(i["bot1"]["dia"]),
}
# The library templates carry "additional bars" (2H16 top and bottom) that Tedds adds to the
# provided area. The app has no such input, so they are switched off.
# (Setting the add-layer count N_{s1_add_tL} to 0 breaks the calc, so the bar counts are zeroed.)
BEAM_ADDITIONAL_BARS_OFF = {
    "N_{s1_add_t_L1}": 0, "N_{s1_add_t_L2}": 0,
    "N_{s1_add_b_L1}": 0, "N_{s1_add_b_L2}": 0,
}

COLUMN_MAP = {
    **COMMON,
    # h = overall depth perpendicular to the y axis (My uses h); b = breadth perpendicular to z.
    "b": lambda i: mm(i["b"]),
    "h": lambda i: mm(i["h"]),
    "c_{nom}": lambda i: mm(i["cover"]),
    "_rcc.ColumnGrade": lambda i: qstr(i["conc"]),
    "_ConcreteClassMain": lambda i: qstr(i["conc"]),
    "d_{g}": lambda i: mm(i["aggSize"]),
    "R": fire_s,
    # N_y = bars per face parallel to the y axis = along b; N_z = along h (both incl. corners)
    "N_{y}": lambda i: i["nb"],
    "N_{z}": lambda i: i["nh"],
    "\\66": lambda i: mm(i["dia"]),
    "\\66_{v}": lambda i: mm(i["linkDia"]),
    # the template enters effective lengths directly ("Eff length direct")
    "l_{y}": lambda i: float(i["L"]),
    "l_{z}": lambda i: float(i["L"]),
    "l_{0y}": lambda i: float(i["L"]) * float(i["betaY"]),
    "l_{0z}": lambda i: float(i["L"]) * float(i["betaZ"]),
    "_rcc.BracedY": lambda i: 1 if i["braced"] else 0,
    "_rcc.BracedZ": lambda i: 1 if i["braced"] else 0,
    # The column item reads its axial load from N_{Ed1} (and N_{Ed2} for a 2nd load case) and
    # rebuilds N_{Ed} from them; setting N_{Ed} alone is silently ignored. All five are set.
    "N_{Ed1}": lambda i: kn(i["NEd"]),
    "N_{Ed2}": lambda i: kn(i["NEd"]),
    "N_{Ed.max}": lambda i: kn(i["NEd"]),
    "N_{Ed.min}": lambda i: kn(i["NEd"]),
    "N_{Ed}": lambda i: kn(i["NEd"]),
    "M_{topy}": lambda i: knm(i["MyTop"]),
    "M_{btmy}": lambda i: knm(i["MyBot"]),
    "M_{topz}": lambda i: knm(i["MzTop"]),
    "M_{btmz}": lambda i: knm(i["MzBot"]),
}
COLUMN_UNMAPPED = {"linkS": "the RC column design item has no link-spacing input (no shear check in this template)",
                   "wk": "no crack-width check in the RC column design item"}

# Quasi-permanent / ULS ratio for the wall crack-width actions (the app sends ULS only).
WALL_MAP = {
    **COMMON,
    "h": lambda i: mm(i["t"]),                             # wall thickness
    "l": lambda i: float(i["L"]),                          # clear height between restraints
    "c_{nom}": lambda i: mm(i["cover"]),
    "_rcc.WallGrade": lambda i: qstr(i["conc"]),
    "d_{g}": lambda i: mm(i["aggSize"]),
    "w_{k_max}": lambda i: mm(i["wk"]),
    "R": fire_s,
    "\\66_{v}": lambda i: mm(i["vDia"]),
    "s_{v}": lambda i: mm(i["vS"]),
    "\\66_{h}": lambda i: mm(i["hDia"]),
    "s_{h}": lambda i: mm(i["hS"]),
    "_rcc.Braced": lambda i: 1 if i["braced"] else 0,
    "f": lambda i: float(i["beta"]),                # effective length factor
    "N_{Ed}": lambda i: kn(i["NEd"]),                      # per metre run
    "M_{top}": lambda i: knm(i["MTop"]),
    "M_{btm}": lambda i: knm(i["MBot"]),
    "N_{Ed_SLS}": lambda i: kn(qp(i, "NGk", "NQk")),
    "M_{top_SLS}": lambda i: knm(qp(i, "MTopGk", "MTopQk")),
    "M_{btm_SLS}": lambda i: knm(qp(i, "MBotGk", "MBotQk")),
}

KIND_MAPS = {"beam": BEAM_MAP, "column": COLUMN_MAP, "wall": WALL_MAP}

# Result variables per kind, first one found wins.
RESULT_VARS = {
    "beam":   {"result": ["_CalcResult"], "util": ["_CalcResultUtil"], "msg": ["_CalcResultMsg"]},
    "column": {"result": ["_CalcResult", "_ResultColumn"], "util": ["_CalcResultUtil", "_ResultUtilColumn"],
               "msg": ["_CalcResultMsg", "_ResultMsgColumn"]},
    "wall":   {"result": ["_CalcResult", "_Result"], "util": ["_CalcResultUtil", "_Utilisation"],
               "msg": ["_CalcResultMsg"]},
}


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Job contract (rule 18)
# ═════════════════════════════════════════════════════════════════════════════════════════════
JOB_APP = "asc-tedds-job"
SUPPORTED_VERSIONS = (1, 2)


def _check(schema, value, path, errs):
    t = schema.get("type")
    types = {"object": dict, "array": list, "string": str, "boolean": bool, "integer": int, "number": (int, float)}
    if t and not (isinstance(value, types[t]) and not (t in ("number", "integer") and isinstance(value, bool))):
        errs.append(f"{path}: expected {t}")
        return
    if "enum" in schema and value not in schema["enum"]:
        errs.append(f"{path}: must be one of {schema['enum']}")
    if t == "object":
        for k in schema.get("required", []):
            if k not in value or value[k] is None:
                errs.append(f"{path}.{k}: missing")
        for k, sub in schema.get("properties", {}).items():
            if k in value and value[k] is not None:
                _check(sub, value[k], f"{path}.{k}", errs)
    if t == "array" and "items" in schema:
        for n, item in enumerate(value):
            _check(schema["items"], item, f"{path}[{n}]", errs)


def validate_job(job):
    """Return [] if the job meets its contract version, else a list of problems. Never repairs."""
    if not isinstance(job, dict) or job.get("app") != JOB_APP:
        return ["not an ASC-TEDDS job (app must be 'asc-tedds-job')"]
    v = job.get("version")
    if v not in SUPPORTED_VERSIONS:
        return [f"job contract version {v!r} is not supported by this runner (supports {SUPPORTED_VERSIONS})"]
    schema = data_file(f"contracts/tedds-job.v{v}")
    errs: list[str] = []
    _check(schema, job, "job", errs)
    for n, c in enumerate(job.get("calcs") or []):
        kind = c.get("kind") if isinstance(c, dict) else None
        if v == 1 and kind == "wall":   # v1 walls carry ULS actions only: crack width needs real G and Q
            errs.append(f"job.calcs[{n}] ({c.get('id')}): wall in a version 1 job has no characteristic G and Q, "
                        "so its quasi-permanent actions cannot be worked out. Re-export the job as version 2.")
            continue
        sub = schema.get("kinds", {}).get(kind)
        if sub and isinstance(c.get("inputs"), dict):
            _check(sub, c["inputs"], f"job.calcs[{n}].inputs", errs)
    return errs


# ═════════════════════════════════════════════════════════════════════════════════════════════
#  Template / XML helpers (rule 17: parsed and edited as XML elements)
# ═════════════════════════════════════════════════════════════════════════════════════════════
def fmt_value(v):
    """Value text as Tedds stores it (escaping is done by the XML writer)."""
    if isinstance(v, str):
        return v
    if isinstance(v, bool):
        return "1" if v else "0"
    v = float(v)
    return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)


class VarBlock:
    """The template's <Variables> element. has / set / add / strip_results / xml."""

    def __init__(self, xml_text):
        self.root = ET.fromstring(xml_text)
        if self.root.tag != "Variables":
            raise ValueError("expected a <Variables> element")

    def _var(self, name):
        for v in self.root.findall("Variable"):
            n = v.find("Name")
            if n is not None and n.text == name:
                return v
        return None

    def has(self, name):
        return self._var(name) is not None

    def set(self, name, value):
        v = self._var(name)
        val = v.find("Value") if v is not None else None
        if val is None:
            raise KeyError(name)
        val.text = fmt_value(value)

    def add(self, name, value, vtype="Dim"):
        v = ET.SubElement(self.root, "Variable")
        ET.SubElement(v, "Name").text = name
        val = ET.SubElement(v, "Value", {"Type": vtype})
        val.text = fmt_value(value)

    def strip_results(self):
        for v in list(self.root.findall("Variable")):
            n = v.find("Name")
            if n is not None and STALE_RESULT_VARS.match(n.text or ""):
                self.root.remove(v)

    def xml(self):
        return ET.tostring(self.root, encoding="unicode")


def read_template(path):
    """(text, library file, item name, VarBlock) from a template .ted."""
    txt = open(path, encoding="utf-8-sig").read()
    doc = ET.fromstring(txt.encode("utf-8"))
    lib = doc.find(".//CalcItem/FileName")
    item = doc.find(".//DataItem/Name")
    var_section = doc.find(".//VariableSections/VariableSection")
    variables = var_section.find("Variables") if var_section is not None else None
    if lib is None or item is None or variables is None:
        raise ValueError("template has no CalcItem FileName / DataItem Name / VariableSections")
    return txt, (lib.text or "").strip(), (item.text or "").strip(), VarBlock(ET.tostring(variables, encoding="unicode"))


def wrap(block, ns):
    return (f'<VariableSections xmlns="{ns}"><VariableSection Id="0">'
            + block.xml() + "</VariableSection></VariableSections>")


def build_overrides(calc_def, block):
    """Return ({var: SI value}, [notes]) for one job calc, or raise ValueError."""
    kind = calc_def["kind"]
    inp = calc_def["inputs"]
    if kind not in KIND_MAPS:
        raise ValueError(f"unknown kind '{kind}'")
    mapping = dict(KIND_MAPS[kind])
    notes = []
    fixed = {}
    if kind == "beam":
        for side, l2map, key in (("top", BEAM_MAP_L2_TOP, "top2"), ("bottom", BEAM_MAP_L2_BOT, "bot2")):
            want2 = inp.get(key, {}).get("n", 0) > 0
            tvar = "N_{s1_t_L2}" if side == "top" else "N_{s1_b_L2}"
            if block.has(tvar):
                mapping.update(l2map)
            elif want2:
                raise ValueError(f"{side} layer 2 given but template '{calc_def['template']}' has no 2nd {side} layer")
        fixed.update({k: v for k, v in BEAM_ADDITIONAL_BARS_OFF.items() if block.has(k)})
        if inp.get("span") is not None:
            notes.append("span not used by the 'RC beam design' item")
    if kind == "column":
        notes += [f"{k} not mapped ({why})" for k, why in COLUMN_UNMAPPED.items() if k in inp]
    if kind == "wall":
        psi2 = data_value("codes/en1990_uk", "psi2", inp["qCategory"])
        notes.append(f"crack-width actions: quasi-permanent G + {psi2:g} Q (category {inp['qCategory']})")
    values = {}
    for var, fn in mapping.items():
        try:
            values[var] = fn(inp)
        except (KeyError, TypeError, ValueError) as e:
            raise ValueError(f"input for {var} missing or invalid ({e})")
    values.update(fixed)
    return values, notes
