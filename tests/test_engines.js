// Rules 12, 13 and 19 on the engines: node tests/test_engines.js
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const fresh = () => { Object.keys(require.cache).forEach(k => delete require.cache[k]); delete globalThis.TR; delete globalThis.LTD; delete globalThis.ASC; };
const truss = () => { fresh(); return require(path.join(ROOT, 'Asc-TRUSS/Source/app/tools/load.js')); };
const ltd = () => { fresh(); require(path.join(ROOT, 'shared/data.js')); return require(path.join(ROOT, 'Asc-LTD/Source/app/src/engine.js')); };

// rule 19: a settings change in the same session gives the same answer as a fresh start
let TR = truss(); const P = JSON.parse(JSON.stringify(TR.sample));
TR.calculate(P); P.settings.fyE = 235; const warm = TR.calculate(P).C.existing.maxU;
TR = truss(); const P2 = JSON.parse(JSON.stringify(TR.sample)); P2.settings.fyE = 235; const cold = TR.calculate(P2).C.existing.maxU;
ok(Math.abs(warm - cold) < 1e-12, `TRUSS: fy changed in session gives max U ${warm.toFixed(4)}, fresh start ${cold.toFixed(4)} (no stale cache)`);
const run = (fy) => { P2.settings.fyE = fy; return TR.calculate(P2).C.existing.maxU; };
const a = run(275), b = run(235), c = run(275);
ok(a === c && b !== a, 'TRUSS: results do not depend on what was calculated before');

// rule 13: one typed model, fixtures load, bad files are refused with reasons
TR = truss();
ok(!!TR.loadProject(TR.sample) && !!TR.loadProject(TR.newProject()), 'TRUSS: example and new project load through the schema');
let msg = ''; try { const bad = JSON.parse(JSON.stringify(TR.sample)); bad.nodes[0].x = 'abc'; TR.loadProject(bad); } catch (e) { msg = e.message; }
ok(/nodes\[0\]\.x: expected a number/.test(msg), 'TRUSS: a bad value is refused, not repaired: ' + msg.split('\n')[1]);
const L = ltd();
for (const f of ['Asc-LTD/Block A/Block A.ltd.json', 'Asc-LTD/Source/app/blockA.ltd.json']) ok(!!L.loadProject(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'))), `LTD: ${path.basename(f)} loads through the schema`);
const typed = L.loadProject({ version: 1, meta: {}, settings: { bearing: '200' }, levels: [{ id: 'a', name: 'L0', datum: '' }], members: [], loads: {} });
ok(typed.settings.bearing === 200 && typed.levels[0].datum === null, 'LTD: numeric text becomes a number, blank becomes empty (CHECK)');

// rule 12: a check that fails stops the calc instead of being skipped
TR = truss(); const orig = TR.checkScenario; TR.checkScenario = () => { throw new Error('boom'); };
let threw = false; try { TR.calculate(JSON.parse(JSON.stringify(TR.sample))); } catch (e) { threw = /boom/.test(e.message); }
TR.checkScenario = orig;
ok(threw, 'TRUSS: an error in a scenario check stops the calculation (no partial results)');

console.log(fails ? `${fails} failed` : 'All engine tests passed'); process.exit(fails ? 1 : 0);
