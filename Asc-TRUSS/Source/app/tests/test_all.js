// ASC-Truss engine tests: node tests/test_all.js
const TR = require('../tools/load.js');
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

// 1. Section properties against published tables (A cm², I cm⁴, i cm)
const tab = [
  ['UB 457x191x74', 94.6, 33300, null], ['UB 533x210x82', 105, 47500, null], ['UB 254x146x31', 39.7, 4410, null],
  ['RSA 60x60x6', 6.91, 22.8, 1.17], ['RSA 90x90x7', 12.2, 92.6, 1.77], ['RSA 100x100x8', 15.5, 145, 1.95], ['RSA 100x65x7', 11.2, 113, 1.40],
];
tab.forEach(([d, A, I, iv]) => { const s = TR.section(d); ok(near(s.g.A / 100, A, 0.02) && near(Math.max(s.g.Iy, s.g.Iz) / 1e4, I, 0.03) && (!iv || near(s.g.iv / 10, iv, 0.03)), `${d}: A ${(s.g.A / 100).toFixed(2)} (${A}), I ${(Math.max(s.g.Iy, s.g.Iz) / 1e4).toFixed(0)} (${I})${iv ? `, iv ${(s.g.iv / 10).toFixed(2)} (${iv})` : ''}`); });
const tee = TR.section('TEE 191x229x37');
ok(near(tee.g.A, TR.section('UB 457x191x74').g.A / 2, 0.001), 'Tee 191x229x37 is half of 457x191x74 UB');
ok(Math.abs(tee.g.ytop - 54) < 1, `Tee 191x229x37 centroid ${tee.g.ytop.toFixed(1)} mm below top of flange (brief: 54)`);
{ // hand check of a Class 4 tee (brief 5.5): S275, stem c = 228.5 - 14.5 - 10.2 = 203.8, t = 9
  const eps = Math.sqrt(235 / 275), c = 228.5 - 14.5 - 10.2, lp = (c / 9) / (28.4 * eps * Math.sqrt(0.43)), rho = (lp - 0.188) / lp ** 2, Aeff = tee.g.A - (1 - rho) * c * 9;
  const info = TR.secInfo(TR.newProject(), tee, 0);
  ok(info.pureC.cls === 4 && near(info.Aeff, Aeff, 0.002), `Tee 191x229x37 in compression: Class ${info.pureC.cls}, λp ${lp.toFixed(3)}, ρ ${rho.toFixed(3)}, Aeff ${info.Aeff.toFixed(0)} mm² (hand ${Aeff.toFixed(0)})`);
}
ok(!!TR.section('TEE 191x226x37').err, 'TEE 191x226x37 (drawing typo, brief 6.A.8) is rejected');

// 2. Solver against closed form: simply supported beam, UDL (one member, 4 elements via stations)
(function () {
  const P = TR.newProject();
  P.nodes = [{ id: 'A', x: 0, y: 0, sup: 'pin' }, { id: 'B', x: 3000, y: 0 }, { id: 'C', x: 6000, y: 0 }, { id: 'D', x: 9000, y: 0 }, { id: 'E', x: 12000, y: 0, sup: 'roller' }];
  P.members = ['AB', 'BC', 'CD', 'DE'].map((p, k) => ({ id: 'M' + k, i: p[0], j: p[1], sec: 'UB 533x210x82', grp: 'Bottom chord' }));
  P.settings.rho = 0; P.loads.bot = [{ desc: 'udl', case: 'G', w: 10, unit: 'kN/m', x1: '', x2: '', stage1: true }];
  const R = TR.analyse(P), r = R.caseE.G1, T = R.topo;
  const I = TR.section('UB 533x210x82', { flip: true }).g.Iy, E = 210000, w = 10, L = 12000;
  const C = T.nmap.get('C'); const d = -r.disp[C.k][1];
  const exact = 5 * w * L ** 4 / (384 * E * I);
  ok(near(d, exact, 0.002), `Beam midspan deflection ${d.toFixed(2)} mm vs 5wL⁴/384EI ${exact.toFixed(2)} mm`);
  const e = T.els.filter(x => x.mem === 'M1').pop(); const f = TR.elForces(e, r.ef[e.idx], r.q[e.idx], e.L);
  ok(near(f.M / 1e6, w * L * L / 8 / 1e6, 0.002), `Beam midspan moment ${(f.M / 1e6).toFixed(1)} kNm vs wL²/8 ${(w * L * L / 8 / 1e6).toFixed(1)} kNm`);
})();

// 3. Pin-jointed triangle: forces by statics
(function () {
  const P = TR.newProject();
  P.nodes = [{ id: 'A', x: 0, y: 0, sup: 'pin' }, { id: 'B', x: 4000, y: 3000 }, { id: 'C', x: 8000, y: 0, sup: 'roller' }];
  P.members = [{ id: 'AB', i: 'A', j: 'B', sec: 'RSA 90x90x7', grp: 'Diagonal' }, { id: 'BC', i: 'B', j: 'C', sec: 'RSA 90x90x7', grp: 'Diagonal' }, { id: 'AC', i: 'A', j: 'C', sec: 'RSA 90x90x7', grp: 'Diagonal' }];
  P.settings.rho = 0; P.loads.nodal = [{ node: 'B', case: 'Qa', Fy: 100, Fx: 0 }];
  const R = TR.analyse(P), r = R.caseE.Qa, T = R.topo;
  const N = (id) => { const e = T.els.find(x => x.mem === id); return TR.elForces(e, r.ef[e.idx], r.q[e.idx] || { qx: 0, qy: 0 }, 0).N / 1000; };
  ok(near(N('AB'), -83.333, 0.001) && near(N('AC'), 66.667, 0.001), `Triangle: AB ${N('AB').toFixed(2)} kN (−83.33), AC ${N('AC').toFixed(2)} kN (+66.67)`);
})();

// 4. 2638 truss: brief section 2.3 line loads and hand check (self-weight off)
(function () {
  const P = JSON.parse(JSON.stringify(TR.sample)); P.settings.rho = 0;
  const R = TR.analyse(P), sc = R.scen.existing;
  const k = sc.combos.findIndex(c => c.eq === '6.10b' && c.lead === 'S' && c.f.Qa > 0);
  ok(k >= 0 && sc.combos[k].name === '1.25G + 1.05Qa + 1.5S', `6.10b snow leading combination: ${sc.combos[k].name}`);
  const f = sc.combos[k].f, sp = 6;
  const gTop = P.loads.top.filter(r => r.case === 'G').reduce((a, r) => a + r.w, 0), gBotJuly = P.loads.bot.filter(r => r.case === 'G' && !/WH1/.test(r.desc)).reduce((a, r) => a + r.w, 0);
  const tJ = (f.G1 * gTop + f.S * 0.5) * sp, bJ = f.G1 * gBotJuly * sp + f.Qa * 0.6 * sp;
  ok(near(tJ, 5.10, 0.01) && near(bJ, 7.15, 0.01) && near(tJ + bJ, 12.25, 0.01), `July-basis line loads: top ${tJ.toFixed(2)}, bottom ${bJ.toFixed(2)}, total ${(tJ + bJ).toFixed(2)} kN/m (brief 5.10 / 7.15 / 12.25)`);
  const gBot = P.loads.bot.filter(r => r.case === 'G').reduce((a, r) => a + r.w, 0);
  const top = tJ, bot = f.G1 * gBot * sp + f.Qa * 0.6 * sp;
  console.log(`     (the example also carries WH1 pipework 0.025 kN/m², so the model total is ${(top + bot).toFixed(2)} kN/m)`);
  const res = sc.res[k].total, T = R.topo;
  const reac = res.reac.reduce((a, x) => a + x.fy, 0) / 1000, span = 52.883;
  ok(near(reac, (top + bot) * span, 0.01), `Total reaction ${reac.toFixed(1)} kN vs ${(top + bot).toFixed(2)} × 52.883 = ${((top + bot) * span).toFixed(1)} kN`);
  const M = (top + bot) * span * span / 8, h = (14097 - 9800) / 1000;
  const e = T.els.find(x => x.mem === 'E28'); const N = TR.elForces(e, res.ef[e.idx], res.q[e.idx], e.L).N / 1000;
  ok(near(N, M / h, 0.03), `Midspan bottom chord ${N.toFixed(0)} kN vs M/h = ${M.toFixed(0)}/${h.toFixed(2)} = ${(M / h).toFixed(0)} kN (brief: about 1,000 kN)`);
})();

// 5. Equilibrium of every case in every model
(function () {
  const P = JSON.parse(JSON.stringify(TR.sample)); const R = TR.analyse(P);
  ['caseE', 'caseS'].forEach(m => TR.CASES.forEach(c => { const r = R[m] && R[m][c]; if (!r) return; const ry = r.reac.reduce((a, x) => a + x.fy, 0), rx = r.reac.reduce((a, x) => a + x.fx, 0); ok(Math.abs(ry + r.Fsum.fy) < 1 && Math.abs(rx + r.Fsum.fx) < 1, `Equilibrium ${m} ${c}: load ${(-r.Fsum.fy / 1000).toFixed(2)} kN, reactions ${(ry / 1000).toFixed(2)} kN`); }));
})();

// 6. Frame support model and fixed webs both solve
(function () {
  const P = JSON.parse(JSON.stringify(TR.sample)); P.settings.support = 'frame'; P.settings.base = 'fixed'; P.settings.webEnds = 'fixed';
  const out = TR.calculate(P); ok(!out.R.errs.some(e => e.sev === 'error'), `Frame model with fixed bases and fixed webs: max utilisation ${out.C.existing.maxU.toFixed(2)}`);
})();

// 7. Wind uplift reverses the bottom chord
(function () {
  const P = JSON.parse(JSON.stringify(TR.sample)); P.loads.top.find(r => r.case === 'W').w = -1.0;
  const out = TR.calculate(P); const c = out.C.existing; const b = c.members.filter(r => r.role === 'bot' && r.env.Nmin < 0).length;
  ok(b > 0 && out.audit.some(a => a.id === 'R10'), `Uplift −1.0 kN/m²: ${b} bottom chord members go into compression and R10 is raised`);
})();

// ---- superseded codes ----
(function () {
  const pc449 = TR.bs449pc(100, 250, 210000), pc449b = TR.bs449pc(40, 250, 210000);
  ok(Math.abs(pc449 - 80) < 2 && Math.abs(pc449b - 139) < 2, `BS 449 Appendix B, grade 43: pc(λ40) = ${pc449b.toFixed(1)} (139), pc(λ100) = ${pc449.toFixed(1)} (≈80) N/mm²`);
  const c = TR.bs5950pc(100, 275, 'c', 205000), b = TR.bs5950pc(100, 275, 'b', 205000), c40 = TR.bs5950pc(40, 275, 'c', 205000);
  ok(Math.abs(c - 125) < 1.5 && Math.abs(b - 141) < 1.5 && Math.abs(c40 - 238) < 1.5, `BS 5950 Table 24, S275 λ100: curve b ${b.toFixed(1)} (141), curve c ${c.toFixed(1)} (125); λ40 curve c ${c40.toFixed(1)} (238)`);
  const P = JSON.parse(JSON.stringify(TR.sample));
  const out = TR.calculate(P);
  const ok3 = ['EC3', 'BS5950', 'BS449'].every(k => out.codes[k] && out.codes[k].existing && out.codes[k].existing.members.length);
  const w = out.R.codes.BS449.existing.combos.filter(x => x.type === 'ULS'), f = out.R.codes.BS5950.existing.combos.filter(x => x.type === 'ULS');
  ok(ok3 && w.every(x => x.f.G1 === 1) && f.some(x => x.f.G1 === 1.4 && x.f.Qr === 1.6), `All three codes run: max U existing EN 1993 ${out.compare.scen.existing.max.EC3.toFixed(2)}, BS 5950 ${out.compare.scen.existing.max.BS5950.toFixed(2)}, BS 449 ${out.compare.scen.existing.max.BS449.toFixed(2)}; BS 449 working loads, BS 5950 1.4G + 1.6Q`);
  // single angle tension, BS 449 cl 42: 60x60x6 welded one leg, a1 = a2 = 342, k = 0.75 → Ae = 598.5, Pt = 98.75 kN
  const r = out.codes.BS449.existing.members.find(m => m.id === 'E88');
  ok(r && Math.abs(r.checks.ten.NtRd / 1000 - 98.75) < 0.2, `BS 449 cl 42 single angle 60x60x6: Pt = ${(r.checks.ten.NtRd / 1000).toFixed(2)} kN (98.75)`);
})();
console.log(fails ? `\n${fails} FAILED` : '\nAll tests passed'); process.exit(fails ? 1 : 0);
