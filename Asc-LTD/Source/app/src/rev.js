/* Revisions: frozen copies of the calc at each issue, and the differences between any two. Global LTDrev. */
(function (root) {
  'use strict';
  const LTD = root.LTD;
  const KEEP = ['levels', 'members', 'loads', 'extras', 'settings', 'areaLoads'];
  const clone = (o) => JSON.parse(JSON.stringify(o === undefined ? null : o));
  const n = (v) => (v === '' || v === null || v === undefined || isNaN(+v)) ? 0 : +v;
  const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
  const STATUS = { P: 'Preliminary', T: 'Tender', C: 'Construction', A: 'As built' };

  function snapshot(P) { const s = {}; KEEP.forEach(k => { s[k] = clone(P[k]); }); s.meta = clone(P.meta); return s; }
  function toProject(snap) {
    const p = LTD.newProject();
    KEEP.forEach(k => { if (snap[k] !== undefined && snap[k] !== null) p[k] = clone(snap[k]); });
    p.settings = Object.assign(LTD.defaultSettings(), p.settings || {});
    p.meta = Object.assign(p.meta, clone(snap.meta || {})); p.keyplan = null;
    return p;
  }
  function baseOf(P, R) {
    const b = {};
    P.members.forEach(m => { const r = R.members[m.id]; if (r) b[m.ref] = { G: r3(r.baseG), Q: r3(r.baseQ), SLS: r3(r.baseSLS), ULS: r3(r.baseULS), perM: r.perM ? r3(r.perM.ULS) : null }; });
    return b;
  }
  function totals(P, R) { let SLS = 0, ULS = 0; P.members.forEach(m => { const r = R.members[m.id]; if (r) { SLS += r.baseSLS; ULS += r.baseULS; } }); return { SLS: r1(SLS), ULS: r1(ULS) }; }

  /** Make a revision record. info: {rev, status, date, desc, by, checked} */
  function make(P, R, info) {
    return Object.assign({ id: LTD.uid('V'), rev: '', status: 'P', date: new Date().toISOString().slice(0, 10), desc: '', by: '', checked: '' }, info,
      { snapshot: snapshot(P), base: baseOf(P, R), totals: totals(P, R), nMembers: P.members.length, nLevels: P.levels.length });
  }
  /** Next code for a status letter: P01, P02 … C01 … */
  function nextCode(revs, status) {
    const pre = (status || 'P').toUpperCase();
    const nums = (revs || []).filter(r => String(r.rev).toUpperCase().startsWith(pre)).map(r => parseInt(String(r.rev).slice(pre.length), 10) || 0);
    return pre + String((nums.length ? Math.max.apply(null, nums) : 0) + 1).padStart(2, '0');
  }

  const SET = { combo: 'Load combination', gG: 'γG', gQ: 'γQ', xi: 'ξ', psi0: 'ψ0 (6.10a)', contG: 'Contingency on dead (%)', contQ: 'Contingency on live (%)', llrMode: 'Live load reduction', llrPsi0: 'ψ0 for αn', llrPercent: 'Flat reduction (%)', density: 'Self-weight density (kN/m³)', baseLift: 'Length below lowest level (m)', bearing: 'Allowable bearing (kPa)', colStress: 'Stress for min. column (N/mm²)', theta0: 'EHF θ0', alphaH: 'EHF αh', alphaM: 'EHF αm' };
  const showSet = (k, v) => k === 'combo' ? (v === '6.10ab' ? 'Eq 6.10a/b' : 'Eq 6.10') : k === 'llrMode' ? ({ none: 'None', ec1: 'EC1 αn', percent: 'Flat %' }[v] || v) : String(v);
  const sizeTxt = (m) => m.shape === 'circ' ? `Ø${m.b}` : `${m.b} x ${m.d}`;

  /**
   * Differences from an older project (A) to a newer one (B). Members match by reference, levels by name.
   * RA / RB are LTD.calculate results (computed if missing).
   */
  function diff(A, B, RA, RB) {
    RA = RA || LTD.calculate(A); RB = RB || LTD.calculate(B);
    const out = { settings: [], levels: [], members: [], loads: [], extras: [], base: [], floor: {}, cells: {}, exAt: {}, added: {}, baseOld: {}, count: 0 };
    // settings
    const sa = A.settings || {}, sb = B.settings || {};
    Object.keys(SET).forEach(k => { if (String(sa[k]) !== String(sb[k]) && !(sa[k] === undefined && sb[k] === undefined)) out.settings.push({ label: SET[k], old: showSet(k, sa[k]), new: showSet(k, sb[k]) }); });
    const pl = (s) => (s.piles || []).map(p => `${p.name} ${p.cap} kN`).join(', ');
    if (pl(sa) !== pl(sb)) out.settings.push({ label: 'Pile types', old: pl(sa) || 'none', new: pl(sb) || 'none' });
    // levels
    const lnA = {}, lnB = {}; A.levels.forEach(l => { lnA[l.name] = l; }); B.levels.forEach(l => { lnB[l.name] = l; });
    const nameA = (id) => (A.levels.find(l => l.id === id) || {}).name || '', nameB = (id) => (B.levels.find(l => l.id === id) || {}).name || '';
    B.levels.forEach(l => {
      const o = lnA[l.name];
      if (!o) { out.levels.push({ level: l.name, txt: `Added at ${LTD.fmt(l.datum, 3)} m` }); return; }
      if (Math.abs(n(o.datum) - n(l.datum)) > 1e-6) out.levels.push({ level: l.name, txt: `Datum ${LTD.fmt(o.datum, 3)} → ${LTD.fmt(l.datum, 3)} m` });
      const so = o.sameAs ? nameA(o.sameAs) : '', sn = l.sameAs ? nameB(l.sameAs) : '';
      if (so !== sn) out.levels.push({ level: l.name, txt: `${so ? 'Same as ' + so : 'Unique'} → ${sn ? 'Same as ' + sn : 'Unique'}` });
    });
    A.levels.forEach(l => { if (!lnB[l.name]) out.levels.push({ level: l.name, txt: 'Removed' }); });
    // members
    const mA = {}, mB = {}; A.members.forEach(m => { mA[m.ref] = m; }); B.members.forEach(m => { mB[m.ref] = m; });
    const runTxt = (P, m, nm) => { const li = LTD.levelIndex(P), [t, b] = LTD.memberRange(P, m, li); return `${P.levels[t] ? P.levels[t].name : ''} to ${P.levels[b] ? P.levels[b].name : ''}`; };
    B.members.forEach(m => {
      const o = mA[m.ref];
      if (!o) { out.members.push({ ref: m.ref, kind: 'added', txt: `Added: ${m.type}, ${sizeTxt(m)} mm, ${runTxt(B, m)}` }); out.added[m.ref] = 1; return; }
      if (o.type !== m.type) out.members.push({ ref: m.ref, kind: 'type', txt: `Type ${o.type} → ${m.type}` });
      if (sizeTxt(o) !== sizeTxt(m)) out.members.push({ ref: m.ref, kind: 'size', txt: `Size ${sizeTxt(o)} → ${sizeTxt(m)} mm` });
      const st = (P, x, nm) => (x.stages || []).map(s => `${s.b}x${s.d} from ${nm(s.fromLevel)}`).join('; ');
      if (st(A, o, nameA) !== st(B, m, nameB)) out.members.push({ ref: m.ref, kind: 'size', txt: `Size changes: ${st(A, o, nameA) || 'none'} → ${st(B, m, nameB) || 'none'}` });
      if (runTxt(A, o) !== runTxt(B, m)) out.members.push({ ref: m.ref, kind: 'run', txt: `Runs ${runTxt(A, o)} → ${runTxt(B, m)}` });
      if ((o.sw !== false) !== (m.sw !== false)) out.members.push({ ref: m.ref, kind: 'sw', txt: `Self-weight ${o.sw !== false ? 'on' : 'off'} → ${m.sw !== false ? 'on' : 'off'}` });
    });
    A.members.forEach(m => { if (!mB[m.ref]) out.members.push({ ref: m.ref, kind: 'removed', txt: 'Removed' }); });
    // floor reactions as typed (after "same as"), per member per level
    B.members.forEach(m => {
      const o = mA[m.ref]; if (!o) return;
      B.levels.forEach(l => {
        const ol = lnA[l.name]; if (!ol) return;
        const vb = LTD.loadAt(B, m.id, l.id), va = LTD.loadAt(A, o.id, ol.id);
        ['g', 'q'].forEach(k => { if (Math.abs(n(va[k]) - n(vb[k])) > 1e-6) { out.loads.push({ ref: m.ref, level: l.name, k, old: n(va[k]), new: n(vb[k]) }); out.cells[m.ref + '|' + l.name + '|' + k] = n(va[k]); } });
      });
    });
    // extra loads
    const ex = (P) => { const o = {}; (P.extras || []).forEach(x => { const m = P.members.find(mm => mm.id === x.memberId), l = P.levels.find(ll => ll.id === x.levelId); if (!m || !l) return; const k = m.ref + '|' + l.name + '|' + (x.desc || ''); o[k] = { ref: m.ref, level: l.name, desc: x.desc || 'Extra', g: n(x.g), q: n(x.q) }; }); return o; };
    const xa = ex(A), xb = ex(B);
    Object.keys(xb).forEach(k => { const a = xa[k], b = xb[k]; if (!a || a.g !== b.g || a.q !== b.q) out.exAt[b.ref + '|' + b.level] = 1; if (!a) out.extras.push({ ref: b.ref, level: b.level, txt: `Added ${b.desc}: Dead ${b.g} / Live ${b.q} kN` }); else if (a.g !== b.g || a.q !== b.q) out.extras.push({ ref: b.ref, level: b.level, txt: `${b.desc}: Dead ${a.g} → ${b.g}, Live ${a.q} → ${b.q} kN` }); });
    Object.keys(xa).forEach(k => { if (!xb[k]) { const a = xa[k]; out.exAt[a.ref + '|' + a.level] = 1; out.extras.push({ ref: a.ref, level: a.level, txt: `Removed ${a.desc}: Dead ${a.g} / Live ${a.q} kN` }); } });
    // calculated floor loads (incl. contingency and extras) and base loads
    A.members.forEach(m => { const r = RA.members[m.id]; if (r) out.baseOld[m.ref] = { G: r.baseG, Q: r.baseQ, SLS: r.baseSLS, ULS: r.baseULS }; });
    B.members.forEach(m => {
      const o = mA[m.ref]; if (!o) return; const ra = RA.members[o.id], rb = RB.members[m.id]; if (!ra || !rb) return;
      const byLv = {}; ra.rows.forEach(x => { byLv[x.level] = x; });
      rb.rows.forEach(x => { const y = byLv[x.level]; if (!y) { if (x.gF || x.qF) out.floor[m.ref + '|' + x.level] = { gF: 0, qF: 0 }; return; } if (Math.abs(x.gF - y.gF) > 0.05 || Math.abs(x.qF - y.qF) > 0.05) out.floor[m.ref + '|' + x.level] = { gF: y.gF, qF: y.qF }; });
      const d = rb.baseULS - ra.baseULS;
      if (Math.abs(d) > 0.05 || Math.abs(rb.baseSLS - ra.baseSLS) > 0.05) out.base.push({ ref: m.ref, old: ra.baseULS, new: rb.baseULS, oldSLS: ra.baseSLS, newSLS: rb.baseSLS, d, pct: ra.baseULS ? d / ra.baseULS * 100 : null });
    });
    out.base.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    out.count = out.settings.length + out.levels.length + out.members.length + out.loads.length + out.extras.length;
    out.totals = { A: totals(A, RA), B: totals(B, RB) };
    return out;
  }

  /** One-line summary per change, for the report and the spreadsheet. */
  function lines(d) {
    const L = [];
    d.settings.forEach(x => L.push(['Design basis', '', `${x.label}: ${x.old} → ${x.new}`]));
    d.levels.forEach(x => L.push(['Level', x.level, x.txt]));
    d.members.forEach(x => L.push(['Member', x.ref, x.txt]));
    const by = {};
    d.loads.forEach(x => { const k = x.ref + '|' + x.level; (by[k] = by[k] || { ref: x.ref, level: x.level, t: [] }).t.push(`${x.k === 'g' ? 'Dead' : 'Live'} ${LTD.fmt(x.old, 1)} → ${LTD.fmt(x.new, 1)}`); });
    Object.values(by).forEach(x => L.push(['Floor load', x.ref, `${x.level}: ${x.t.join(', ')} kN`]));
    d.extras.forEach(x => L.push(['Extra load', x.ref, `${x.level}: ${x.txt}`]));
    return L;
  }

  root.LTDrev = { STATUS, snapshot, toProject, make, nextCode, diff, lines, baseOf, totals };
  if (typeof module !== 'undefined') module.exports = root.LTDrev;
})(typeof globalThis !== 'undefined' ? globalThis : this);
