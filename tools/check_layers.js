// Rule 15 CI guard: data > model > analysis > checks > outputs/adapters > apps, no upward references, no loops.
// A file may use names defined in its own layer or lower ones. Only apps may touch the DOM or storage.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const LAYERS = ['data', 'model', 'analysis', 'checks', 'outputs', 'apps'];
const FILES = {
  'shared/data.js': 'data', 'shared/model.js': 'model',
  'Asc-LTD/Source/app/src/engine.js': 'analysis', 'Asc-LTD/Source/app/src/legacy.js': 'outputs',
  'Asc-LTD/Source/app/src/dxf.js': 'outputs', 'Asc-LTD/Source/app/src/reactions.js': 'outputs',
  'Asc-LTD/Source/app/src/rev.js': 'outputs', 'Asc-LTD/Source/app/src/xlsx.js': 'outputs', 'Asc-LTD/Source/app/src/app.js': 'apps',
  'Asc-TRUSS/Source/app/src/sections.js': 'analysis', 'Asc-TRUSS/Source/app/src/engine.js': 'analysis',
  'Asc-TRUSS/Source/app/src/checks.js': 'checks', 'Asc-TRUSS/Source/app/src/oldcodes.js': 'checks',
  'Asc-TRUSS/Source/app/src/io.js': 'outputs', 'Asc-TRUSS/Source/app/src/sample.js': 'outputs',
  'Asc-TRUSS/Source/app/src/xlsx.js': 'outputs', 'Asc-TRUSS/Source/app/src/app.js': 'apps',
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
const src = {}; Object.keys(FILES).forEach(f => { src[f] = strip(fs.readFileSync(path.join(ROOT, f), 'utf8')); });
// who defines what: global objects, TR./LTD. members, ASC.data / ASC.model
const owner = {};
const def = (name, f) => { if (!owner[name] || LAYERS.indexOf(FILES[f]) < LAYERS.indexOf(FILES[owner[name]])) owner[name] = f; };
for (const [f, s] of Object.entries(src)) {
  (s.match(/root\.(LTD\w*|TR\w*)\s*=/g) || []).forEach(m => def(m.match(/root\.(\w+)/)[1], f));
  (s.match(/\bTR\.(\w+)\s*=(?!=)/g) || []).forEach(m => def('TR.' + m.match(/TR\.(\w+)/)[1], f));
  const api = s.match(/const api = \{([^}]*)\}/) || s.match(/Object\.assign\(root\.LTD \|\| \{\}, \{([^}]*)\}\)/);
  if (api) api[1].split(',').map(x => x.trim().split(':')[0].trim()).filter(Boolean).forEach(n => def('LTD.' + n, f));
  if (/ASC\.data = /.test(s)) def('ASC.data', f); if (/ASC\.model = /.test(s)) def('ASC.model', f);
}
let fail = 0; const edges = {};
for (const [f, s] of Object.entries(src)) {
  const L = LAYERS.indexOf(FILES[f]);
  const uses = new Set([...(s.match(/\b(?:TR|LTD)\.\w+|\bLTD\w+|\bTRxlsx|\bASC\.(?:data|model)/g) || [])]);
  for (const u of uses) {
    const o = owner[u]; if (!o || o === f) continue;
    (edges[f] = edges[f] || new Set()).add(o);
    if (LAYERS.indexOf(FILES[o]) > L) { console.log(`FAIL ${f} (${FILES[f]}) uses ${u} from ${o} (${FILES[o]})`); fail++; }
  }
  if (FILES[f] !== 'apps') {
    const body = s.replace(/typeof window !== "" \? window : globalThis|typeof window !== ""|\(typeof window[^)]*\)/g, '');
    const dom = body.match(/\b(document|localStorage|sessionStorage|navigator|alert|confirm|prompt)\b|\bwindow\./g);
    if (dom) { console.log(`FAIL ${f} (${FILES[f]}) touches the page: ${[...new Set(dom)].join(', ')}`); fail++; }
  }
}
// loops between files (A uses B and B uses A, directly or not)
const seen = new Set(), stack = new Set();
const visit = (f, trail) => { if (stack.has(f)) { console.log('FAIL import loop: ' + [...trail, f].join(' -> ')); fail++; return; } if (seen.has(f)) return; seen.add(f); stack.add(f); (edges[f] || []).forEach(g => visit(g, [...trail, f])); stack.delete(f); };
Object.keys(src).forEach(f => visit(f, []));
console.log(fail ? `${fail} layering problem(s)` : `OK: ${Object.keys(src).length} files follow data > model > analysis > checks > outputs > apps, no loops`);
process.exit(fail ? 1 : 0);
