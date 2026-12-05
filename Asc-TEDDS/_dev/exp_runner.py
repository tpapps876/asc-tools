"""Experiment harness on top of runner/tedds_runner.py: run one job calc with variants of the
input block and print chosen variables. Always kills the TeddsCalc.exe it started.

python exp_runner.py <job> <id> <variant> [vars,...]
variants: base | strip | changed | strip+changed
"""
import os, re, sys, json, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "runner"))
import tedds_runner as R
import pythoncom

STRIP = r"^(_Preview\d+.*|_TableSubs\d+.*|_Result.*|_Utilisation|_CalcResult.*|UF.*|_URAxialLoad.*)$"


def strip_vars(block, pat):
    def keep(m):
        name = re.search(r"<Name>(.*?)</Name>", m.group(0), re.S).group(1)
        return "" if re.match(pat, name) else m.group(0)
    return re.sub(r"<Variable[^s>]*>.*?</Variable>\s*", keep, block, flags=re.S)


def main():
    job, cid, variant = sys.argv[1:4]
    show = sys.argv[4].split(",") if len(sys.argv) > 4 else []
    extra = json.loads(sys.argv[5]) if len(sys.argv) > 5 else {}
    j = json.load(open(job, encoding="utf-8"))
    c = [x for x in j["calcs"] if x["id"] == cid][0]
    tdir = os.path.join(R.ASC_TEDDS_DIR, j["templateDir"])
    ttxt, lib, item, block = R.read_template(os.path.join(tdir, c["template"]))
    values, notes = R.build_overrides(c, block)
    values.update(extra)
    for k, v in values.items():
        block = R.set_var(block, k, v) if R.has_var(block, k) else R.add_var(block, k, v)
    if "strip" in variant:
        block = strip_vars(block, STRIP)
    if "changed" in variant:
        block = R.set_var(block, "_InputChanged", 1)
    block = R.add_var(block, "_CalcUI", R.CALC_UI_HIDDEN)
    pythoncom.CoInitialize()
    w = R.Watcher(); w.start()
    t = R.Tedds(w)
    try:
        t.start()
        w.arm(120)
        t0 = time.time()
        try:
            t.calc.InitializeCalc(lib, item, R.wrap(block))
        except Exception as e:
            print("ERR", e, t.calc.errors)
        w.disarm()
        f = t.calc.Functions
        print(f"{variant}: {time.time()-t0:.1f}s status={t.calc.Status} events={w.events}")
        for n in show:
            print(" ", n, "=", f.GetVar(n).ToString() if f.VarExists(n) else None)
        if "--pdf" in sys.argv:
            open(f"exp_{cid}_{variant}.pdf", "wb").write(t.calc.GetOutput(2).encode("utf-16-le", "surrogatepass"))
            open(f"exp_{cid}_{variant}_vars.xml", "w", encoding="utf-8").write(t.calc.GetVariables())
    finally:
        w.stop.set()
        t.close()
        print("TeddsCalc left:", R.teddscalc_pids())


if __name__ == "__main__":
    main()
