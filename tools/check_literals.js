// Rule 10 CI guard: fails if a hardcoded number is added to tool code.
// 1) BANNED: code/material/job values that now live in data/ must never reappear in code.
// 2) BUDGET: every other numeric literal is counted per file; the count may only go down.
//    After removing literals, run with --update to lower the budget. Raising it needs review.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BUDGET = path.join(__dirname, 'literal_budget.json');
const FILES = [
  ...['engine', 'legacy', 'dxf', 'xlsx', 'reactions', 'rev', 'app'].map(f => `Asc-LTD/Source/app/src/${f}.js`),
  ...['sections', 'engine', 'members', 'io', 'checks', 'oldcodes', 'xlsx', 'app'].map(f => `Asc-TRUSS/Source/app/src/${f}.js`),
  'Asc-TEDDS/runner/tedds_runner.py', 'Asc-TEDDS/runner/tedds_job.py', 'shared/data.js', 'shared/model.js',
];
// values with one home in data/ (rule 3) and job values that must not be defaults (rule 4)
const BANNED = ['1.35', '0.925', '210000', '81000', '78.5', '1675', '1125', '1600', '19.3', '0.65'];
const TRIVIAL = new Set(['0', '1', '2', '0.5', '10', '100', '1000', '1e3', '1e6', '1e-6', '1e-9', '1e9']);
const strip = (src, py) => src
  .replace(py ? /#[^\n]*/g : /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')           // comments
  .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');                        // string literals
const lits = (src) => (src.match(/(?<![\w.$#])\d+(?:\.\d+)?(?:e-?\d+)?(?![\w])/gi) || []);
const update = process.argv.includes('--update');
const budget = fs.existsSync(BUDGET) ? JSON.parse(fs.readFileSync(BUDGET, 'utf8')) : {};
let fail = 0; const now = {};
for (const f of FILES) {
  const L = lits(strip(fs.readFileSync(path.join(ROOT, f), 'utf8'), f.endsWith('.py')));
  const banned = L.filter(x => BANNED.includes(x));
  if (banned.length) { console.log(`FAIL ${f}: banned value(s) ${[...new Set(banned)].join(', ')} belong in data/`); fail++; }
  const n = L.filter(x => !TRIVIAL.has(x)).length; now[f] = n;
  if (!update && budget[f] !== undefined && n > budget[f]) { console.log(`FAIL ${f}: ${n} numeric literals, budget ${budget[f]}. Move the new number into data/.`); fail++; }
  else if (!update && budget[f] === undefined) { console.log(`FAIL ${f}: not in literal_budget.json`); fail++; }
}
if (update) { fs.writeFileSync(BUDGET, JSON.stringify(now, null, 1) + '\n'); console.log('budget written', now); }
else console.log(fail ? `${fail} problem(s)` : `OK: no banned values, ${Object.values(now).reduce((a, b) => a + b, 0)} literals within budget`);
process.exit(fail ? 1 : 0);
