// Rule 9 results snapshot: node tools/baseline.js <outDir>
// Runs every engine on the fixed fixture projects and writes deterministic JSON.
// Compare two snapshots with: node tools/compare.js <before> <after>
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const out = process.argv[2] || path.join(ROOT, 'baseline');
fs.mkdirSync(out, { recursive: true });
const round = v => (typeof v === 'number' && isFinite(v) ? +v.toPrecision(10) : v);
const clean = (o, seen = new WeakSet()) => {
  if (o === null || typeof o !== 'object') return typeof o === 'function' ? undefined : round(o);
  if (seen.has(o)) return '[circular]'; seen.add(o);
  if (Array.isArray(o)) return o.map(x => clean(x, seen));
  const r = {}; for (const k of Object.keys(o).sort()) { const v = clean(o[k], seen); if (v !== undefined) r[k] = v; } return r;
};
const write = (name, data) => { fs.writeFileSync(path.join(out, name), JSON.stringify(clean(data), null, 1)); console.log('wrote', name); };

(async () => {
  // ---- ASC-Truss: sample under every scenario
  const TR = require(path.join(ROOT, 'Asc-TRUSS/Source/app/tools/load.js'));
  for (const sc of Object.keys(TR.SCENARIOS || { existing: 1 })) {
    const P = JSON.parse(JSON.stringify(TR.sample)); P.settings.scenario = sc;
    const o = TR.calculate(P);
    write(`truss_2638_${sc}.json`, { codes: o.codes, compare: o.compare, audit: o.audit, errs: o.R.errs || [] });
  }
  // ---- Load Takedown: fixtures through calc and spreadsheet export
  const app = path.join(ROOT, 'Asc-LTD/Source/app');
  globalThis.ExcelJS = require(path.join(app, 'node_modules/exceljs'));
  for (const f of ['engine.js', 'legacy.js', 'xlsx.js', 'rev.js']) require(path.join(app, 'src', f));
  const LTD = globalThis.LTD;
  const fixtures = { blockA_fixture: path.join(app, 'blockA.ltd.json'), blockA_issued: path.join(ROOT, 'Asc-LTD/Block A/Block A.ltd.json') };
  for (const [name, file] of Object.entries(fixtures)) {
    const p = JSON.parse(fs.readFileSync(file, 'utf8'));
    const R = LTD.calculate(p);
    write(`ltd_${name}_calc.json`, R);
    const wb = await globalThis.LTDxlsx.exportWorkbook(p, R);
    const cells = {};
    wb.eachSheet(ws => { const s = cells[ws.name] = {}; ws.eachRow((row, r) => row.eachCell((c, k) => { const v = c.value; s[`${r}:${k}`] = v && v.formula ? { f: v.formula, r: v.result } : (v instanceof Date ? 'DATE' : v); })); });
    write(`ltd_${name}_xlsx.json`, cells);
  }
})().catch(e => { console.error(e); process.exit(1); });
