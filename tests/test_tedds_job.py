"""ASC-TEDDS runner, pure part: contract (rule 18) and template XML edited as data (rule 17).

Golden check: the new VarBlock edits give exactly the same XML (canonical form) as the
original text/regex edits, on every template, for the sample job.  python tests/test_tedds_job.py
"""
import copy, json, os, re, sys
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape as xml_escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Asc-TEDDS", "runner"))
import tedds_job as T  # noqa: E402

fails = 0


def ok(c, msg):
    global fails
    print(("PASS " if c else "FAIL ") + msg)
    fails += 0 if c else 1


# ---- original text helpers (as in tedds_runner.py before rule 17), kept only as the reference
def old_read(path):
    txt = open(path, encoding="utf-8-sig").read()
    lib = re.search(r"<CalcItem[^>]*>\s*<FileName>(.*?)</FileName>", txt, re.S)
    item = re.search(r"<DataItem>\s*<Name>(.*?)</Name>", txt, re.S)
    vb = re.search(r"<VariableSections>\s*<VariableSection[^>]*>\s*(<Variables>.*?</Variables>)", txt, re.S)
    un = lambda s: s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").strip()
    return un(lib.group(1)), un(item.group(1)), vb.group(1)


def old_fmt(v):
    if isinstance(v, str):
        return xml_escape(v)
    if isinstance(v, bool):
        return "1" if v else "0"
    v = float(v)
    return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)


def old_has(b, n):
    return f"<Name>{xml_escape(n)}</Name>" in b


def old_set(b, n, v):
    pat = re.compile(r"(<Name>" + re.escape(xml_escape(n)) + r"</Name>\s*<Value[^>]*>)(.*?)(</Value>)", re.S)
    new, k = pat.subn(lambda m: m.group(1) + old_fmt(v) + m.group(3), b, count=1)
    assert k == 1, n
    return new


def old_add(b, n, v, t="Dim"):
    return b.replace("</Variables>", f"<Variable>\n<Name>{xml_escape(n)}</Name>\n<Value Type=\"{t}\">{old_fmt(v)}</Value>\n</Variable>\n</Variables>", 1)


def old_strip(b):
    def keep(m):
        name = re.search(r"<Name>(.*?)</Name>", m.group(0), re.S).group(1)
        return "" if T.STALE_RESULT_VARS.match(name) else m.group(0)
    return re.sub(r"<Variable(?: [^>]*)?>.*?</Variable>\s*", keep, b, flags=re.S)


def canon(xml):
    """Element structure, tags, attributes and stripped text: whitespace between elements ignored."""
    def walk(e):
        return (e.tag, sorted(e.attrib.items()), (e.text or "").strip(), [walk(c) for c in e])
    return walk(ET.fromstring(xml))


job1 = json.load(open(os.path.join(ROOT, "tests", "fixtures", "tedds-job.v1.json")))
e1 = T.validate_job(job1)
ok(len(e1) == 1 and "version 1 job has no characteristic G and Q" in e1[0], "v1 job with a wall is refused: crack width needs real G and Q")
job = json.load(open(os.path.join(ROOT, "tests", "fixtures", "tedds-job.v2.json")))
ok(T.validate_job(job) == [], "sample job meets contract v2")
wall = next(c for c in job["calcs"] if c["kind"] == "wall")
psi2 = T.data_value("codes/en1990_uk", "psi2", "B_office")
want = (180 + psi2 * 60) * 1000
got = T.WALL_MAP["N_{Ed_SLS}"](wall["inputs"])
ok(psi2 == 0.3 and abs(got - want) < 1e-9, f"wall quasi-permanent N = G + psi2 Q = 180 + {psi2} x 60 = {got / 1000:g} kN/m (EN 1990 6.5.3)")
nq = dict(wall["inputs"]); nq.pop("NQk")
ok(any("NQk: missing" in e for e in T.validate_job(dict(job, calcs=[dict(wall, inputs=nq)]))), "a wall without Q is refused, not estimated")
bad = copy.deepcopy(job)
bad["calcs"][2]["inputs"].pop("fireMins")
bad["calcs"][3]["inputs"]["NEd"] = "350"
errs = T.validate_job(bad)
ok(any("fireMins: missing" in e for e in errs) and any("NEd: expected number" in e for e in errs),
   "missing / mistyped inputs are reported, not defaulted: " + "; ".join(errs))
ok(T.validate_job(dict(job, version=3)) and T.validate_job({"app": "x"}), "unknown contract version or app is refused")

tdir = os.path.join(ROOT, "Asc-TEDDS", "TEDDS Templates")
by_kind = {c["kind"]: c for c in job["calcs"]}
for f in sorted(os.listdir(tdir)):
    path = os.path.join(tdir, f)
    kind = "beam" if f.startswith("RC Beam") else "column" if "Column" in f else "wall"
    c = dict(copy.deepcopy(by_kind[kind]), template=f)
    if kind == "beam" and "1T" in f:
        c["inputs"]["top2"] = {"n": 0, "dia": 0}
    if kind == "beam" and "+ 1B" in f:
        c["inputs"]["bot2"] = {"n": 0, "dia": 0}
    _, lib, item, blk = T.read_template(path)
    olib, oitem, ob = old_read(path)
    ok((lib, item) == (olib, oitem) and canon(blk.xml()) == canon(ob), f"{f}: template read matches")
    if "Analysis" in f:  # pre-existing: no beam mapping for the '+ Analysis' templates (runner reports ERROR)
        ok(not blk.has("b_{s1}") and not old_has(ob, "b_{s1}"), f"{f}: has no beam-design inputs (not mappable), same as before")
        continue
    values, _ = T.build_overrides(c, blk)
    for var, v in values.items():
        blk.set(var, v)
        ob = old_set(ob, var, v)
    blk.strip_results()
    ob = old_strip(ob)
    blk.add("_CalcUI", 0) if not blk.has("_CalcUI") else blk.set("_CalcUI", 0)
    ob = old_add(ob, "_CalcUI", 0) if not old_has(ob, "_CalcUI") else old_set(ob, "_CalcUI", 0)
    ok(canon(blk.xml()) == canon(ob), f"{f}: {len(values)} inputs set, results stripped: same XML as before")

print(f"{fails} failed" if fails else "All TEDDS job tests passed")
sys.exit(1 if fails else 0)
