// data/ sanity: every reference resolves, defaults hold no job values, and missing inputs are flagged.
const A = require('../shared/data.js'), D = A.data;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const tool of ['ltd', 'truss']) {
  let s; try { s = D.defaults(tool); ok(true, `${tool}: every "from" reference resolves`); } catch (e) { ok(false, `${tool}: ${e.message}`); continue; }
  const req = D.get(`defaults/${tool}.required`);
  ok(Object.keys(req).every(k => D.isMissing(D.getPath(s, k))), `${tool}: required project inputs start empty (CHECK), not copied from a job`);
  ok(D.missing(tool, s).length === Object.keys(req).length, `${tool}: missing() flags all required inputs on a new project`);
}
ok(D.holeDia(16) === 18 && D.holeDia(27) === 30 && isNaN(D.holeDia(null)), 'hole diameter from bolt size (EN 1090-2), NaN when bolt size missing');
ok(D.fyAtThickness(355, 20) === 345 && D.fyAtThickness(275, 50) === 255, 'fy thickness steps from materials/steel');
let threw = false; try { D.get('codes/en1990_uk.nope'); } catch (e) { threw = true; } ok(threw, 'a missing data value throws, never defaults');
// rule 19: editing data/ is picked up without a restart
const fs = require('fs'), path = require('path'), tmp = path.join(__dirname, '..', 'data', 'zz_reload_test.json');
fs.writeFileSync(tmp, '{"v": 1}'); D.reload(); const v1 = D.get('zz_reload_test.v');
fs.writeFileSync(tmp, '{"v": 2, "pad": true}'); const t = Date.now(); while (Date.now() - t < 1100) { /* wait past the 1 s check interval */ }
const v2 = D.get('zz_reload_test.v'); fs.unlinkSync(tmp); D.reload();
ok(v1 === 1 && v2 === 2, 'a changed data file is re-read (no stale data)');
console.log(fails ? `${fails} failed` : 'All data tests passed'); process.exit(fails ? 1 : 0);
