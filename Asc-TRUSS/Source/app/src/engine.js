/* ASC-Truss engine: model, 2D frame analysis, loads, purlins, combinations.
 * Units inside the solver: N and mm. Inputs and outputs: kN, kNm, mm, m.
 */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};
  // all numbers come from data/ through the shared loader (rules 1-4)
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('../../../../shared/data.js');
  const D = ASC.data;
  const M = (ASC.model || require('../../../../shared/model.js').model);
  const num = (v) => (D.isMissing(v) ? NaN : +v); // missing input -> NaN -> CHECK (rule 5)
  TR.version = '1.0';
  const CASES = ['G1', 'G2', 'Gt', 'Qa', 'Qr', 'S', 'W'];
  TR.CASES = CASES;
  TR.CASE_INFO = {
    G: 'Permanent', G1: 'Permanent, present before strengthening (State 1)', G2: 'Permanent, added after strengthening',
    Gt: 'Temporary works (State 1)', Qa: 'Imposed, access / ceiling', Qr: 'Imposed, roof Category H', S: 'Snow', W: 'Wind',
  };
  TR.SCENARIOS = {
    existing: 'Existing truss, final loads',
    state1: 'State 1: existing truss during the works',
    staged: 'Strengthened, staged (State 1 + State 2 stresses summed)',
    strengthened: 'Strengthened, all load on the strengthened section',
  };
  TR.fmt = function (v, d) {
    if (typeof v === 'number' && isNaN(v)) return ASC.CHECK; // a missing input fed this value
    if (v === null || v === undefined || v === '' || !isFinite(v)) return '';
    d = d === undefined ? 0 : d;
    const s = Number(v).toFixed(d); return (s === '-0' || /^-0\.0*$/.test(s)) ? s.slice(1) : s;
  };

  TR.defaultSettings = function () { return D.defaults('truss'); };
  TR.newProject = function () {
    return {
      v: 1, meta: { job: '', title: 'Untitled truss', client: '', truss: 'Typical truss', by: '', checked: '', date: new Date().toISOString().slice(0, 10), rev: 'P01', notes: '' },
      settings: TR.defaultSettings(), nodes: [], members: [], sections: [],
      loads: { top: [], bot: [], points: [], nodal: [] }, combos: { custom: [] },
    };
  };
  /** The one way a project enters the tool (rule 13): checked against data/schemas/truss.project.json. */
  TR.loadProject = function (raw) { return M.load('truss', raw, TR.newProject); };
  TR.role = function (m) {
    const g = String(m.grp || '').toLowerCase();
    if (/col/.test(g)) return 'col';
    if (/top/.test(g)) return 'top';
    if (/bot/.test(g)) return 'bot';
    return 'web';
  };

  // ---------------- section resolution ----------------
  // returns {des, flip} for a section ref ("SB02", "2No. SB08", or a direct designation)
  TR.resolveRef = function (P, ref) {
    ref = String(ref || '').trim();
    if (!ref) return { err: 'No section' };
    const hit = (P.sections || []).find(s => s.ref.toLowerCase() === ref.toLowerCase());
    if (hit) return { des: hit.des, ref };
    const m = ref.match(/^2\s*No\.?\s*(.+)$/i);
    if (m) {
      const base = (P.sections || []).find(s => s.ref.toLowerCase() === m[1].trim().toLowerCase());
      const des = base ? base.des : m[1];
      const r = des.match(/^RSA\s*(.+)$/i);
      if (r) return { des: '2RSA ' + r[1] + ' g10', ref };
    }
    if (TR.parseSection(ref).err) return { err: `Section "${ref}" is not defined on the Sections tab` };
    return { des: ref, ref };
  };
  TR.memberSection = function (P, m, which, pos) { // pos: X (mm) for spliced members
    let ref = which === 'S' && m.secS ? m.secS : m.sec;
    if (m.sec2 && m.spliceX !== undefined && m.spliceX !== null && m.spliceX !== '' && pos !== undefined && !(which === 'S' && m.secS)) {
      const ni = TR.nodeById(P, m.i), nj = TR.nodeById(P, m.j);
      if (ni && nj) { const before = (pos - ni.x) * (m.spliceX - ni.x) >= 0 && Math.abs(pos - ni.x) < Math.abs(m.spliceX - ni.x); if (!before) ref = m.sec2; }
    }
    const r = TR.resolveRef(P, ref);
    if (r.err) return r;
    const role = TR.role(m);
    const s = TR.section(r.des, { flip: role === 'bot' && !m.flipOff });
    if (s.err) return { err: s.err, ref };
    return { s, ref, des: r.des };
  };
  let nodeIdx = null, nodeIdxP = null;
  TR.nodeById = function (P, id) {
    if (nodeIdxP !== P.nodes || !nodeIdx || nodeIdx.size !== P.nodes.length) { nodeIdx = new Map(P.nodes.map(n => [n.id, n])); nodeIdxP = P.nodes; }
    return nodeIdx.get(id);
  };

  // ---------------- purlins ----------------
  TR.purlins = function (P) {
    const tops = P.members.filter(m => TR.role(m) === 'top').map(m => ({ m, a: TR.nodeById(P, m.i), b: TR.nodeById(P, m.j) })).filter(o => o.a && o.b)
      .map(o => o.a.x <= o.b.x ? { m: o.m, a: o.a, b: o.b } : { m: o.m, a: o.b, b: o.a }).sort((p, q) => p.a.x - q.a.x);
    if (!tops.length) return { list: [], segs: [] };
    // chain with cumulative slope length
    let s = 0; const segs = tops.map(o => { const L = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y); const r = Object.assign({}, o, { s0: s, L }); s += L; return r; });
    const Ltot = s, x0 = segs[0].a.x, x1 = segs[segs.length - 1].b.x;
    let apex = segs[0].a; segs.forEach(g => { if (g.b.y > apex.y) apex = g.b; });
    const apexS = segs.reduce((acc, g) => (Math.abs(g.a.x - apex.x) < 1 ? g.s0 : Math.abs(g.b.x - apex.x) < 1 ? g.s0 + g.L : acc), 0);
    const atS = (sv) => { for (const g of segs) { if (sv <= g.s0 + g.L + 1e-6) { const t = Math.max(0, Math.min(1, (sv - g.s0) / g.L)); return { g, t, x: g.a.x + t * (g.b.x - g.a.x), y: g.a.y + t * (g.b.y - g.a.y) }; } } const g = segs[segs.length - 1]; return { g, t: 1, x: g.b.x, y: g.b.y }; };
    const sAtX = (X) => { for (const g of segs) { if (X <= g.b.x + 1e-6) { const t = Math.max(0, Math.min(1, (X - g.a.x) / ((g.b.x - g.a.x) || 1))); return g.s0 + t * g.L; } } return Ltot; };
    const pu = P.settings.purlin || {};
    let S = [];
    const custom = String(pu.custom || '').split(/[\s,;]+/).map(Number).filter(v => isFinite(v) && v !== 0 || v === 0 && String(pu.custom).trim().startsWith('0'));
    if (String(pu.custom || '').trim()) S = custom.map(sAtX);
    else {
      const sp = num(pu.spacing), f = num(pu.first), n = Math.max(0, Math.round(num(pu.perSide)));
      for (let k = 0; k < n; k++) { const v = f + k * sp; if (v < apexS - 1) S.push(v); }
      for (let k = 0; k < n; k++) { const v = Ltot - (f + k * sp); if (v > apexS + 1) S.push(v); }
      if (pu.ridge) S.push(apexS);
    }
    S = Array.from(new Set(S.map(v => Math.round(v * 10) / 10))).sort((a, b) => a - b);
    const list = S.map((sv, k) => {
      const lo = k === 0 ? 0 : (S[k - 1] + sv) / 2, hi = k === S.length - 1 ? Ltot : (S[k + 1] + sv) / 2;
      const p = atS(sv);
      // split tributary each side of the apex
      const tribL = Math.max(0, Math.min(hi, apexS) - lo), tribR = Math.max(0, hi - Math.max(lo, apexS));
      const planL = Math.max(0, atS(Math.min(hi, apexS)).x - atS(lo).x) * (tribL > 0 ? 1 : 0), planR = Math.max(0, atS(hi).x - atS(Math.max(lo, apexS)).x) * (tribR > 0 ? 1 : 0);
      const nrm = (g) => { const L = g.L; return [-(g.b.y - g.a.y) / L, (g.b.x - g.a.x) / L]; };
      const gl = atS(Math.max(lo, Math.min(sv - 1, apexS - 1))).g, gr = atS(Math.min(hi, Math.max(sv + 1, apexS + 1))).g;
      return { k: k + 1, s: sv, x: p.x, y: p.y, mem: p.g.m.id, t: p.g.a === TR.nodeById(P, p.g.m.i) ? p.t : 1 - p.t, tribL, tribR, planL, planR, nL: nrm(gl), nR: nrm(gr) };
    });
    return { list, segs, Ltot, apex, apexS, x0, x1 };
  };

  // ---------------- model build ----------------
  function stationList(P, m, ni, nj, role, pur, extraX) {
    const ts = [0, 1];
    const L = Math.hypot(nj.x - ni.x, nj.y - ni.y), dx = nj.x - ni.x;
    const tAtX = (X) => dx ? (X - ni.x) / dx : null;
    const addT = (t) => { if (t !== null && t > 1e-4 && t < 1 - 1e-4) ts.push(t); };
    if (role === 'top') pur.list.forEach(p => { if (p.mem === m.id) addT(p.t); });
    (extraX[role] || []).forEach(X => addT(tAtX(X)));
    if (m.sec2 && m.spliceX !== '' && m.spliceX !== undefined && m.spliceX !== null) addT(tAtX(+m.spliceX));
    if ((role === 'top' || role === 'bot' || role === 'col') && ts.length === 2) addT(0.5);
    const u = Array.from(new Set(ts.map(t => Math.round(t * 1e6) / 1e6))).sort((a, b) => a - b);
    // drop stations closer than 5 mm
    const out = [u[0]]; for (let k = 1; k < u.length; k++) if ((u[k] - out[out.length - 1]) * L > 5 || k === u.length - 1) { if (k === u.length - 1 && (u[k] - out[out.length - 1]) * L <= 5 && out.length > 1) out.pop(); out.push(u[k]); }
    return out;
  }

  /** Build the analysis topology (shared by the existing and strengthened models). */
  TR.buildTopology = function (P) {
    const s = P.settings, errs = [];
    const frame = s.support === 'frame';
    const nodes = [], nmap = new Map();
    const addNode = (o) => { o.k = nodes.length; nodes.push(o); return o; };
    P.nodes.forEach(n => nmap.set(n.id, addNode({ id: n.id, x: +n.x, y: +n.y, phys: true, sup: n.sup || '' })));
    const pur = TR.purlins(P);
    const extraX = { top: [], bot: [] };
    (P.loads.points || []).forEach(p => { if (p.x !== '' && p.x !== undefined && isFinite(+p.x)) (extraX[p.chord === 'top' ? 'top' : 'bot']).push(+p.x); });
    (P.loads.bot || []).forEach(r => { ['x1', 'x2'].forEach(k => { if (r[k] !== '' && r[k] !== undefined && r[k] !== null && isFinite(+r[k])) extraX.bot.push(+r[k]); }); });
    const els = [], mems = [];
    // truss model: column stubs (T0-B0) act as pinned end posts, otherwise the support reaction only reaches the truss through bending of the end bottom chord panel
    const active = P.members.filter(m => !m.off);
    active.forEach(m => {
      const ni = nmap.get(m.i), nj = nmap.get(m.j), role = TR.role(m);
      if (!ni || !nj) { errs.push({ sev: 'error', id: 'R02', ref: m.id, msg: `Member ${m.id} uses a node that does not exist (${!ni ? m.i : m.j})` }); return; }
      const L = Math.hypot(nj.x - ni.x, nj.y - ni.y);
      if (L < 1) { errs.push({ sev: 'error', id: 'R03', ref: m.id, msg: `Member ${m.id} has zero length` }); return; }
      const ts = stationList(P, m, ni, nj, role, pur, extraX);
      const chain = [ni];
      for (let k = 1; k < ts.length - 1; k++) chain.push(addNode({ id: m.id + '.' + k, x: ni.x + ts[k] * (nj.x - ni.x), y: ni.y + ts[k] * (nj.y - ni.y), phys: false, mem: m.id, sup: '' }));
      chain.push(nj);
      const ends = m.ends && m.ends !== 'auto' ? m.ends : (role === 'web' ? s.webEnds : role === 'col' && !frame ? 'pinned' : 'fixed');
      const mo = { m, role, L, ni, nj, els: [], ts };
      for (let k = 0; k < chain.length - 1; k++) {
        const a = chain[k], b = chain[k + 1];
        const e = { idx: els.length, a: a.k, b: b.k, mi: mems.length, mem: m.id, role, x0: ts[k] * L, L: Math.hypot(b.x - a.x, b.y - a.y), relA: k === 0 && ends === 'pinned', relB: k === chain.length - 2 && ends === 'pinned', midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
        e.c = (b.x - a.x) / e.L; e.s = (b.y - a.y) / e.L;
        els.push(e); mo.els.push(e.idx);
      }
      mems.push(mo);
    });
    // frame: columns from each support node down to base level
    if (frame) {
      const colRef = (P.members.find(m => TR.role(m) === 'col') || {}).sec || 'UB 533x210x82';
      P.nodes.filter(n => n.sup).forEach(n => {
        const top = nmap.get(n.id); const base = addNode({ id: n.id + '-base', x: top.x, y: +s.baseY || 0, phys: false, sup: s.base === 'fixed' ? 'fixed' : 'pin', gen: true });
        const m = { id: 'COL-' + n.id, i: base.id, j: n.id, sec: colRef, grp: 'Column (generated)', gen: true };
        const L = Math.hypot(top.x - base.x, top.y - base.y);
        const mid = addNode({ id: m.id + '.1', x: top.x, y: (top.y + base.y) / 2, phys: false, mem: m.id, sup: '' });
        const mo = { m, role: 'col', L, ni: base, nj: top, els: [], ts: [0, 0.5, 1], gen: true };
        [[base, mid, 0], [mid, top, 0.5]].forEach(([a, b, t]) => { const e = { idx: els.length, a: a.k, b: b.k, mi: mems.length, mem: m.id, role: 'col', x0: t * L, L: L / 2, relA: false, relB: false, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 }; e.c = (b.x - a.x) / e.L; e.s = (b.y - a.y) / e.L; els.push(e); mo.els.push(e.idx); });
        mems.push(mo);
        top.sup = s.colRestraint === 'eaves' ? 'hx' : '';
      });
    }
    // node ordering for a narrow band: sort by x then y
    const order = nodes.map(n => n.k).sort((p, q) => (nodes[p].x - nodes[q].x) || (nodes[p].y - nodes[q].y));
    const pos = new Array(nodes.length); order.forEach((k, i) => { pos[k] = i; });
    nodes.forEach(n => { n.eq = pos[n.k]; });
    return { nodes, els, mems, pur, errs, nmap };
  };

  /** element section properties for a model ('E' existing / 'S' strengthened) */
  TR.assignSections = function (P, T, which) {
    const errs = [];
    const prop = T.els.map(e => {
      const mo = T.mems[e.mi], m = mo.m;
      const r = TR.memberSection(P, m, which, e.midX);
      if (r.err) { errs.push({ sev: 'error', id: 'R05', ref: m.id, msg: `${m.id}: ${r.err}` }); return null; }
      const loss = Math.max(0, Math.min(90, +m.loss || 0)) / 100;
      const g = r.s.g;
      return { s: r.s, des: r.des, ref: r.ref, A: g.A * (1 - loss), I: g.Iy * (1 - loss), loss };
    });
    return { prop, errs };
  };

  // ---------------- element stiffness ----------------
  function kLocal(E, A, I, L) {
    const a = E * A / L, b = 12 * E * I / L ** 3, c = 6 * E * I / L ** 2, d = 4 * E * I / L, f = 2 * E * I / L;
    return [[a, 0, 0, -a, 0, 0], [0, b, c, 0, -b, c], [0, c, d, 0, -c, f], [-a, 0, 0, a, 0, 0], [0, -b, -c, 0, b, -c], [0, c, f, 0, -c, d]];
  }
  // static condensation of released rotational dofs; returns {k, f(fixed end forces)}
  function condense(k, f, rel) {
    if (!rel.length) return { k, f };
    const keep = [0, 1, 2, 3, 4, 5].filter(i => !rel.includes(i));
    // invert krr (1x1 or 2x2)
    let inv;
    if (rel.length === 1) { const v = k[rel[0]][rel[0]]; inv = [[1 / v]]; }
    else { const a = k[rel[0]][rel[0]], b = k[rel[0]][rel[1]], c = k[rel[1]][rel[0]], d = k[rel[1]][rel[1]], det = a * d - b * c; inv = [[d / det, -b / det], [-c / det, a / det]]; }
    const kk = [0, 1, 2, 3, 4, 5].map(() => [0, 0, 0, 0, 0, 0]), ff = [0, 0, 0, 0, 0, 0];
    for (const i of keep) {
      for (const j of keep) {
        let v = k[i][j];
        for (let p = 0; p < rel.length; p++) for (let q = 0; q < rel.length; q++) v -= k[i][rel[p]] * inv[p][q] * k[rel[q]][j];
        kk[i][j] = v;
      }
      let w = f[i];
      for (let p = 0; p < rel.length; p++) for (let q = 0; q < rel.length; q++) w -= k[i][rel[p]] * inv[p][q] * f[rel[q]];
      ff[i] = w;
    }
    return { k: kk, f: ff };
  }
  function fefUDL(qx, qy, L) { return [-qx * L / 2, -qy * L / 2, -qy * L * L / 12, -qx * L / 2, -qy * L / 2, qy * L * L / 12]; }
  // NB: fixed-end forces here are the forces the restraints exert on the element ("reactions"),
  // sign: for downward qy (<0) the end shear is +qL/2 (upward), the i-end moment +qL²/12 (anticlockwise).

  // ---------------- loads per case ----------------
  /** returns per case: {F: nodal loads [ {k, fx, fy, m} ], q: Map(el -> {qx,qy} global N/mm)} for model which */
  TR.buildLoads = function (P, T, sec, which, secE) {
    const s = P.settings, sp = num(s.spacing) / 1000; // m
    const L = {}; CASES.forEach(c => { L[c] = { nodal: [], qg: new Map() }; });
    const addQ = (c, ei, wx, wy) => { const o = L[c].qg.get(ei) || { wx: 0, wy: 0 }; o.wx += wx; o.wy += wy; L[c].qg.set(ei, o); };
    const g1 = (row) => row.stage1 === undefined ? true : !!row.stage1;
    const caseOf = (row) => row.case === 'G' ? (g1(row) ? 'G1' : 'G2') : row.case;
    // self-weight (N/mm): existing part -> G1, added steel -> G2
    const allow = 1 + num(s.swAllow) / 100, rho = num(s.rho) * 1e-6;
    T.els.forEach((e, i) => {
      const p = sec.prop[i]; if (!p) return;
      const pe = secE ? secE.prop[i] : p;
      const AE = pe ? pe.A : p.A;
      addQ('G1', i, 0, -AE * rho * allow);
      if (p.A > AE + 1e-6) addQ('G2', i, 0, -(p.A - AE) * rho * allow);
    });
    // roof loads at purlins
    const pur = T.pur;
    const nodeAt = (X, Y) => { let best = null, bd = 1e9; T.nodes.forEach(n => { const d = Math.hypot(n.x - X, n.y - Y); if (d < bd) { bd = d; best = n; } }); return bd < 6 ? best : null; };
    (P.loads.top || []).forEach(row => {
      const c = caseOf(row); if (!L[c]) return;
      const w = +row.w || 0; if (!w) return;
      pur.list.forEach(p => {
        const n = nodeAt(p.x, p.y); if (!n) return;
        let fx = 0, fy = 0;
        const sides = [['left', p.tribL, p.planL, p.nL], ['right', p.tribR, p.planR, p.nR]];
        for (const [side, ts, tp, nv] of sides) {
          if (row.side && row.side !== 'both' && row.side !== side) continue;
          if (row.basis === 'normal') { const F = w * sp * ts; fx += -F * nv[0]; fy += -F * nv[1]; }
          else if (row.basis === 'plan') fy -= w * sp * tp;
          else fy -= w * sp * ts;
        }
        L[c].nodal.push({ k: n.k, fx, fy, m: 0 }); // kN/m x mm = N
      });
    });
    // bottom chord line loads
    (P.loads.bot || []).forEach(row => {
      const c = caseOf(row); if (!L[c]) return;
      const w = +row.w || 0; if (!w) return;
      const wl = row.unit === 'kN/m' ? w : w * sp; // kN/m = N/mm
      const x1 = row.x1 === '' || row.x1 === undefined || row.x1 === null ? -1e12 : +row.x1, x2 = row.x2 === '' || row.x2 === undefined || row.x2 === null ? 1e12 : +row.x2;
      T.els.forEach((e, i) => {
        if (e.role !== 'bot') return;
        if (e.midX < Math.min(x1, x2) || e.midX > Math.max(x1, x2)) return;
        addQ(c, i, 0, -wl * Math.abs(e.c)); // per member length, from a plan load
      });
    });
    // point loads at X on a chord
    (P.loads.points || []).forEach(row => {
      const c = caseOf(row); if (!L[c]) return;
      const Pk = +row.P || 0; if (!Pk) return;
      const role = row.chord === 'top' ? 'top' : 'bot';
      let best = null, bd = 1e9;
      T.nodes.forEach(n => { const ok = (n.phys && T.mems.some(mo => mo.role === role && (mo.ni === n || mo.nj === n))) || (!n.phys && T.mems.find(mo => mo.m.id === n.mem && mo.role === role)); if (!ok) return; const d = Math.abs(n.x - row.x); if (d < bd) { bd = d; best = n; } });
      if (best) L[c].nodal.push({ k: best.k, fx: 0, fy: -Pk * 1000, m: 0 });
    });
    // nodal loads
    (P.loads.nodal || []).forEach(row => {
      const c = caseOf(row); if (!L[c]) return;
      const n = T.nmap.get(String(row.node).trim()); if (!n) return;
      L[c].nodal.push({ k: n.k, fx: (+row.Fx || 0) * 1000, fy: -(+row.Fy || 0) * 1000, m: 0 });
    });
    return L;
  };

  // ---------------- solver ----------------
  TR.solveModel = function (P, T, sec, loads) {
    const s = P.settings, E = num(s.E);
    const nn = T.nodes.length, n = nn * 3;
    const dofOf = (k, i) => T.nodes[k].eq * 3 + i;
    // element matrices
    const em = T.els.map((e, i) => {
      const p = sec.prop[i]; if (!p) return null;
      const k = kLocal(E, p.A, Math.max(p.I, 1), e.L);
      const rel = []; if (e.relA) rel.push(2); if (e.relB) rel.push(5);
      const kc = condense(k, [0, 0, 0, 0, 0, 0], rel).k;
      const dofs = [dofOf(e.a, 0), dofOf(e.a, 1), dofOf(e.a, 2), dofOf(e.b, 0), dofOf(e.b, 1), dofOf(e.b, 2)];
      return { k, kc, rel, dofs };
    });
    if (em.some(x => !x)) return { err: 'Some members have no valid section, so the truss cannot be analysed.' };
    // bandwidth
    let bw = 0; em.forEach(x => { const mn = Math.min(...x.dofs), mx = Math.max(...x.dofs); bw = Math.max(bw, mx - mn); });
    const K = new Float64Array(n * (bw + 1)); // banded upper storage: K[i][j] j>=i at i*(bw+1) + (j-i)
    const addK = (i, j, v) => { if (j < i) { const t = i; i = j; j = t; } K[i * (bw + 1) + (j - i)] += v; };
    T.els.forEach((e, i) => {
      const x = em[i], c = e.c, sn = e.s;
      const Tm = [[c, sn, 0], [-sn, c, 0], [0, 0, 1]];
      // global = T^T k T (block)
      const kg = [0, 1, 2, 3, 4, 5].map(() => [0, 0, 0, 0, 0, 0]);
      for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
        let v = 0; const A = Math.floor(a / 3), B = Math.floor(b / 3), ia = a % 3, ib = b % 3;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) v += Tm[p][ia] * x.kc[A * 3 + p][B * 3 + q] * Tm[q][ib];
        kg[a][b] = v;
      }
      x.kg = kg;
      for (let a = 0; a < 6; a++) for (let b = a; b < 6; b++) { const da = x.dofs[a], db = x.dofs[b]; if (da === db && a !== b) addK(da, db, 2 * kg[a][b]); else addK(da, db, kg[a][b]); }
    });
    // restraints
    const fixed = new Uint8Array(n);
    T.nodes.forEach(nd => {
      const sp = nd.sup; if (!sp) return;
      if (sp === 'pin' || sp === 'fixed') { fixed[dofOf(nd.k, 0)] = 1; fixed[dofOf(nd.k, 1)] = 1; }
      if (sp === 'roller') fixed[dofOf(nd.k, 1)] = 1;
      if (sp === 'hx') fixed[dofOf(nd.k, 0)] = 1;
      if (sp === 'fixed') fixed[dofOf(nd.k, 2)] = 1;
    });
    let maxd = 0; for (let i = 0; i < n; i++) maxd = Math.max(maxd, K[i * (bw + 1)]);
    const freeRot = [];
    for (let i = 0; i < n; i++) {
      const d = K[i * (bw + 1)];
      if (fixed[i] || (i % 3 === 2 && Math.abs(d) < 1e-9 * maxd)) {
        if (!fixed[i]) freeRot.push(i);
        for (let j = i; j <= Math.min(n - 1, i + bw); j++) K[i * (bw + 1) + (j - i)] = 0;
        for (let j = Math.max(0, i - bw); j < i; j++) K[j * (bw + 1) + (i - j)] = 0;
        K[i * (bw + 1)] = maxd || 1;
      }
    }
    // LDL^T style elimination on the band (symmetric)
    const W = bw + 1;
    const diag0 = new Float64Array(n); for (let i = 0; i < n; i++) diag0[i] = K[i * W];
    for (let k = 0; k < n; k++) {
      const piv = K[k * W];
      if (!(Math.abs(piv) > 1e-8 * diag0[k])) {
        const nd = T.nodes.find(x => x.eq === Math.floor(k / 3));
        return { err: `The truss is a mechanism: no stiffness for ${['horizontal', 'vertical', 'rotational'][k % 3]} movement at node ${nd ? nd.id : '?'}. Check supports and member connectivity.`, node: nd && nd.id };
      }
      const lim = Math.min(n - 1, k + bw);
      for (let i = k + 1; i <= lim; i++) {
        const kik = K[k * W + (i - k)]; if (!kik) continue;
        const f = kik / piv;
        for (let j = i; j <= lim; j++) K[i * W + (j - i)] -= f * K[k * W + (j - k)];
      }
    }
    const solve = (F) => {
      const x = Float64Array.from(F);
      for (let k = 0; k < n; k++) { const piv = K[k * W]; const lim = Math.min(n - 1, k + bw); for (let i = k + 1; i <= lim; i++) { const kik = K[k * W + (i - k)]; if (kik) x[i] -= kik / piv * x[k]; } }
      for (let k = n - 1; k >= 0; k--) { let v = x[k]; const lim = Math.min(n - 1, k + bw); for (let j = k + 1; j <= lim; j++) v -= K[k * W + (j - k)] * x[j]; x[k] = v / K[k * W]; }
      return x;
    };
    // per case
    const res = {};
    for (const c of CASES) {
      const Lc = loads[c];
      const F = new Float64Array(n);
      const nodalApplied = new Float64Array(n);
      Lc.nodal.forEach(l => { F[dofOf(l.k, 0)] += l.fx; F[dofOf(l.k, 1)] += l.fy; F[dofOf(l.k, 2)] += l.m; nodalApplied[dofOf(l.k, 0)] += l.fx; nodalApplied[dofOf(l.k, 1)] += l.fy; });
      const qloc = new Array(T.els.length);
      const fefs = new Array(T.els.length);
      T.els.forEach((e, i) => {
        const q = Lc.qg.get(i); if (!q) return;
        const qx = q.wx * e.c + q.wy * e.s, qy = -q.wx * e.s + q.wy * e.c;
        qloc[i] = { qx, qy };
        const x = em[i];
        const f0 = fefUDL(qx, qy, e.L);
        const fc = condense(x.k, f0, x.rel).f;
        fefs[i] = fc;
        // equivalent nodal loads = -T^T fc
        const gl = toGlobal(fc, e.c, e.s);
        for (let a = 0; a < 6; a++) F[x.dofs[a]] -= gl[a];
      });
      let any = false; for (let i = 0; i < n; i++) if (F[i]) { any = true; break; }
      if (!any) { res[c] = null; continue; }
      for (let i = 0; i < n; i++) if (fixed[i] || freeRot.includes(i)) F[i] = 0;
      const d = solve(F);
      // element end forces (local) = kc * u_local + fef
      const ef = T.els.map((e, i) => {
        const x = em[i];
        const ug = x.dofs.map(dd => d[dd]);
        const ul = toLocal(ug, e.c, e.s);
        const f = [0, 0, 0, 0, 0, 0];
        for (let a = 0; a < 6; a++) { let v = fefs[i] ? fefs[i][a] : 0; for (let b = 0; b < 6; b++) v += x.kc[a][b] * ul[b]; f[a] = v; }
        return f;
      });
      // reactions at restrained dofs
      const R = new Float64Array(n);
      T.els.forEach((e, i) => { const gl = toGlobal(ef[i], e.c, e.s); em[i].dofs.forEach((dd, a) => { R[dd] += gl[a]; }); });
      const reac = [];
      T.nodes.forEach(nd => { if (!nd.sup) return; const r = [0, 1, 2].map(j => { const dd = dofOf(nd.k, j); return fixed[dd] ? (R[dd] - nodalApplied[dd]) : 0; }); reac.push({ k: nd.k, id: nd.id, fx: r[0], fy: r[1], m: r[2] }); });
      const disp = T.nodes.map(nd => [d[dofOf(nd.k, 0)], d[dofOf(nd.k, 1)], d[dofOf(nd.k, 2)]]);
      res[c] = { ef, q: qloc, reac, disp, Fsum: sumLoads(Lc, T) };
    }
    return { res };
  };
  function toGlobal(f, c, s) { return [c * f[0] - s * f[1], s * f[0] + c * f[1], f[2], c * f[3] - s * f[4], s * f[3] + c * f[4], f[5]]; }
  function toLocal(u, c, s) { return [c * u[0] + s * u[1], -s * u[0] + c * u[1], u[2], c * u[3] + s * u[4], -s * u[3] + c * u[4], u[5]]; }
  function sumLoads(Lc, T) {
    let fx = 0, fy = 0;
    Lc.nodal.forEach(l => { fx += l.fx; fy += l.fy; });
    Lc.qg.forEach((q, i) => { fx += q.wx * T.els[i].L; fy += q.wy * T.els[i].L; });
    return { fx, fy };
  }

  // ---------------- combinations ----------------
  /** combos for a scenario. Factors refer to G1, G2, Gt, Qa, Qr, S, W */
  TR.combinations = function (P, scenario, present) {
    const s = P.settings, ps = s.psi || {}, gQ = +s.gQ, gs = +s.gGsup, gi = +s.gGinf, xi = +s.xi;
    const has = (c) => present[c];
    const state1 = scenario === 'state1';
    const vars = ['Qa', 'Qr', 'S', 'W'].filter(c => has(c) && !(state1 && c === 'Qa'));
    const excl = (set) => set.includes('Qr') && (set.includes('S') || set.includes('W'));
    const subsets = [];
    for (let mask = 1; mask < (1 << vars.length); mask++) { const set = vars.filter((v, i) => mask & (1 << i)); if (!excl(set)) subsets.push(set); }
    const out = [], seen = new Set();
    const G = (f) => state1 ? { G1: f, G2: 0 } : { G1: f, G2: f };
    const add = (type, eq, f, lead) => {
      const full = Object.assign({ G1: 0, G2: 0, Gt: 0, Qa: 0, Qr: 0, S: 0, W: 0 }, f);
      const variants = state1 && has('Gt') ? [Object.assign({}, full, { Gt: full.G1 }), full] : [full];
      for (const v of variants) {
        const key = type + CASES.map(c => (+v[c]).toFixed(4)).join(',');
        if (seen.has(key)) continue; seen.add(key);
        out.push({ type, eq, f: v, lead, name: comboName(v, state1) });
      }
    };
    const psi = (c) => num(ps[c]);
    if (s.combo === '6.10') {
      add('ULS', '6.10', G(gs));
      for (const set of subsets) for (const lead of set) { const f = G(gs); set.forEach(c => { f[c] = c === lead ? gQ : gQ * psi(c); }); add('ULS', '6.10', f, lead); }
    } else {
      add('ULS', '6.10a', G(gs));
      for (const set of subsets) {
        const fa = G(gs); set.forEach(c => { fa[c] = gQ * psi(c); }); add('ULS', '6.10a', fa);
        for (const lead of set) { const f = G(xi * gs); set.forEach(c => { f[c] = c === lead ? gQ : gQ * psi(c); }); add('ULS', '6.10b', f, lead); }
      }
    }
    // favourable permanent (uplift / reversal)
    for (const set of subsets) for (const lead of set) { const f = G(gi); set.forEach(c => { f[c] = c === lead ? gQ : gQ * psi(c); }); add('ULS', 'G fav', f, lead); }
    // SLS characteristic
    add('SLS', 'char', G(1));
    for (const set of subsets) for (const lead of set) { const f = G(1); set.forEach(c => { f[c] = c === lead ? 1 : psi(c); }); add('SLS', 'char', f, lead); }
    // custom
    (P.combos && P.combos.custom || []).forEach(cu => {
      if (cu.scenario && cu.scenario !== 'all' && cu.scenario !== scenario) return; if (cu.code && cu.code !== 'EC3') return;
      const f = {}; CASES.forEach(c => { f[c] = +(cu.f && cu.f[c] !== undefined ? cu.f[c] : (c === 'G1' || c === 'G2') && cu.f && cu.f.G !== undefined ? cu.f.G : 0) || 0; });
      if (state1) f.G2 = 0;
      out.push({ type: cu.type || 'ULS', eq: 'custom', f, name: cu.name || comboName(f, state1), custom: true });
    });
    out.forEach((c, i) => { c.id = (c.type === 'ULS' ? 'U' : 'S') + (i + 1); });
    let u = 0, sl = 0; out.forEach(c => { c.id = c.type === 'ULS' ? 'U' + (++u) : 'S' + (++sl); });
    return out;
  };

  // load combinations belong to analysis (rule 15); member checks for these codes stay in oldcodes.js
  // ---------- combinations ----------
  /** BS 5950-1 Table 2 and BS 449 working-load combinations */
  TR.combinationsOld = function (P, scenario, present, code) {
    const has = (c) => present[c], state1 = scenario === 'state1';
    const imp = ['Qa', 'Qr', 'S'].filter(c => has(c) && !(state1 && c === 'Qa'));
    const wind = has('W');
    const isets = [[]];
    for (let mask = 1; mask < (1 << imp.length); mask++) { const set = imp.filter((v, i) => mask & (1 << i)); if (set.includes('Qr') && set.includes('S')) continue; isets.push(set); }
    const out = [], seen = new Set();
    const G = (f) => state1 ? { G1: f, G2: 0 } : { G1: f, G2: f };
    const add = (type, eq, f, allow) => {
      const full = Object.assign({ G1: 0, G2: 0, Gt: 0, Qa: 0, Qr: 0, S: 0, W: 0 }, f);
      const variants = state1 && has('Gt') ? [Object.assign({}, full, { Gt: full.G1 }), full] : [full];
      for (const v of variants) {
        const key = type + TR.CASES.map(c => (+v[c]).toFixed(4)).join(',');
        if (seen.has(key)) continue; seen.add(key);
        out.push({ type, eq, f: v, allow: allow || 1, name: TR.comboName(v, state1) + (allow > 1 ? ' (stresses +25%)' : '') });
      }
    };
    if (code === 'BS5950') {
      const F = D.get('codes/bs5950-1');
      isets.forEach(set => { const f = G(F.dead); set.forEach(c => { f[c] = F.imposed; }); add('ULS', 'D + I', f); });
      if (wind) {
        add('ULS', 'D + W', Object.assign(G(F.dead), { W: F.wind }));
        add('ULS', 'D + W (uplift)', Object.assign(G(F.dead_restoring), { W: F.wind }));
        isets.forEach(set => { if (!set.length || set.includes('Qr')) return; const f = G(F.combined); set.forEach(c => { f[c] = F.combined; }); f.W = F.combined; add('ULS', 'D + I + W', f); });
      }
    } else {
      isets.forEach(set => { const f = G(1); set.forEach(c => { f[c] = 1; }); add('ULS', 'D + I', f, 1); });
      if (wind) isets.forEach(set => { if (set.includes('Qr')) return; const f = G(1); set.forEach(c => { f[c] = 1; }); f.W = 1; add('ULS', set.length ? 'D + I + W' : 'D + W', f, D.get('codes/bs449-2.wind_overstress')); });
    }
    // serviceability: unfactored
    isets.forEach(set => { const f = G(1); set.forEach(c => { f[c] = 1; }); add('SLS', 'service', f); });
    if (wind) isets.forEach(set => { if (set.includes('Qr')) return; const f = G(1); set.forEach(c => { f[c] = 1; }); f.W = 1; add('SLS', 'service', f); });
    (P.combos && P.combos.custom || []).forEach(cu => {
      if (cu.code !== code) return; if (cu.scenario && cu.scenario !== 'all' && cu.scenario !== scenario) return; // custom combinations apply to the code they name
      const f = {}; TR.CASES.forEach(c => { f[c] = +((cu.f || {})[c] ?? ((c === 'G1' || c === 'G2') ? (cu.f || {}).G : 0)) || 0; });
      const al = code === 'BS449' && f.W ? D.get('codes/bs449-2.wind_overstress') : 1; out.push({ type: cu.type || 'ULS', eq: 'custom', f, allow: al, name: (cu.name || TR.comboName(f, state1)) + (al > 1 ? ' (stresses +25%)' : ''), custom: true });
    });
    let u = 0, sl = 0; out.forEach(c => { c.id = c.type === 'ULS' ? (code === 'BS449' ? 'W' : 'F') + (++u) : 'S' + (++sl); });
    return out;
  };

  function comboName(f, state1) {
    const parts = [];
    const fmtf = (v) => { const t = (Math.round(v * 100) / 100).toString(); return t === '1' ? '' : t; };
    if (f.G1 && (f.G2 === f.G1)) parts.push(fmtf(f.G1) + 'G'); else { if (f.G1) parts.push(fmtf(f.G1) + (state1 ? 'G' : 'G1')); if (f.G2) parts.push(fmtf(f.G2) + 'G2'); }
    ['Gt', 'Qa', 'Qr', 'S', 'W'].forEach(c => { if (f[c]) parts.push(fmtf(f[c]) + c); });
    return parts.join(' + ') || '0';
  }
  TR.comboName = comboName;

  // ---------------- design codes ----------------
  /** codes run on every analysis: EN 1993 always, plus the superseded British Standards when compare is on */
  TR.codeList = function (P) { const c = P.settings.compare === false ? [TR.activeCode(P)] : ['EC3', 'BS5950', 'BS449']; return c.includes(TR.activeCode(P)) ? c : c.concat([TR.activeCode(P)]); };
  TR.activeCode = function (P) { const c = P.settings.code; return c === 'BS5950' || c === 'BS449' ? c : 'EC3'; };

  // ---------------- run everything ----------------
  TR.analyse = function (P) {
    const t0 = Date.now();
    const out = { errs: [], scen: {}, codes: {}, topo: null };
    const T = TR.buildTopology(P); out.topo = T; out.errs.push(...T.errs);
    if (!T.els.length) { out.errs.push({ sev: 'error', id: 'R01', msg: 'No members to analyse. Import or enter the nodes and members on the Geometry tab.' }); return out; }
    const secE = TR.assignSections(P, T, 'E'); out.errs.push(...secE.errs);
    const hasS = P.members.some(m => m.secS);
    const secS = hasS ? TR.assignSections(P, T, 'S') : null; if (secS) secS.errs.forEach(e => { if (!out.errs.find(x => x.msg === e.msg)) out.errs.push(e); });
    out.secE = secE; out.secS = secS;
    if (secE.prop.some(p => !p) || (secS && secS.prop.some(p => !p))) return out;
    const LE = TR.buildLoads(P, T, secE, 'E', null);
    const LS = hasS ? TR.buildLoads(P, T, secS, 'S', secE) : null;
    out.loadsE = LE; out.loadsS = LS;
    const sE = TR.solveModel(P, T, secE, LE);
    if (sE.err) { out.errs.push({ sev: 'error', id: 'R01', msg: sE.err, ref: sE.node }); return out; }
    let sS = null;
    if (hasS) { sS = TR.solveModel(P, T, secS, LS); if (sS.err) { out.errs.push({ sev: 'error', id: 'R01', msg: sS.err, ref: sS.node }); return out; } }
    out.caseE = sE.res; out.caseS = sS ? sS.res : null;
    const present = {}; CASES.forEach(c => { present[c] = !!sE.res[c]; });
    out.present = present;
    const scens = hasS ? ['existing', 'state1', 'staged', 'strengthened'] : ['existing', 'state1'];
    for (const sc of scens) {
      if (sc === 'state1' && !present.Gt && !hasS) continue;
      for (const code of TR.codeList(P)) {
        const combos = code === 'EC3' ? TR.combinations(P, sc, present) : TR.combinationsOld(P, sc, present, code);
        (out.codes[code] = out.codes[code] || {})[sc] = { combos, res: combos.map(c => combine(T, sc, c, sE.res, sS && sS.res)) };
      }
    }
    out.code = TR.activeCode(P);
    out.scen = out.codes[out.code] || {};
    out.ms = Date.now() - t0;
    return out;
  };

  // combine case results into a combination result; returns {stage1, stage2, total} element end forces etc.
  function combine(T, sc, c, RE, RS) {
    const nE = T.els.length;
    const part = (R, f) => {
      const ef = Array.from({ length: nE }, () => [0, 0, 0, 0, 0, 0]), q = Array.from({ length: nE }, () => ({ qx: 0, qy: 0 }));
      const disp = T.nodes.map(() => [0, 0, 0]); const reac = new Map();
      for (const cs of CASES) {
        const k = f[cs]; if (!k || !R[cs]) continue;
        const r = R[cs];
        for (let i = 0; i < nE; i++) { const a = r.ef[i], o = ef[i]; for (let j = 0; j < 6; j++) o[j] += k * a[j]; if (r.q[i]) { q[i].qx += k * r.q[i].qx; q[i].qy += k * r.q[i].qy; } }
        r.disp.forEach((d, i) => { disp[i][0] += k * d[0]; disp[i][1] += k * d[1]; disp[i][2] += k * d[2]; });
        r.reac.forEach(x => { const o = reac.get(x.id) || { id: x.id, k: x.k, fx: 0, fy: 0, m: 0 }; o.fx += k * x.fx; o.fy += k * x.fy; o.m += k * x.m; reac.set(x.id, o); });
      }
      return { ef, q, disp, reac: Array.from(reac.values()) };
    };
    const add = (a, b) => ({
      ef: a.ef.map((x, i) => x.map((v, j) => v + b.ef[i][j])), q: a.q.map((x, i) => ({ qx: x.qx + b.q[i].qx, qy: x.qy + b.q[i].qy })),
      disp: a.disp.map((x, i) => x.map((v, j) => v + b.disp[i][j])),
      reac: a.reac.map(x => { const y = b.reac.find(z => z.id === x.id) || { fx: 0, fy: 0, m: 0 }; return { id: x.id, k: x.k, fx: x.fx + y.fx, fy: x.fy + y.fy, m: x.m + y.m }; }),
    });
    if (sc === 'existing' || sc === 'state1') { const t = part(RE, c.f); return { total: t }; }
    if (sc === 'strengthened') { const t = part(RS, c.f); return { total: t }; }
    // staged: G1 (and Gt) on existing; rest on strengthened
    const f1 = Object.assign({}, c.f, { G2: 0, Qa: 0, Qr: 0, S: 0, W: 0 });
    const f2 = Object.assign({}, c.f, { G1: 0, Gt: 0 });
    const s1 = part(RE, f1), s2 = part(RS, f2);
    return { stage1: s1, stage2: s2, total: add(s1, s2) };
  }

  /** internal forces (N tension +, V, M sagging + in the member's "up" sense) at local x along element */
  TR.elForces = function (e, f, q, x) {
    const N = -f[0] - q.qx * x;
    const V = f[1] + q.qy * x;
    const M = -f[2] + f[1] * x + q.qy * x * x / 2;
    const s = e.c < -1e-9 ? -1 : 1; // orient so +M = tension on the global-lower side for chords
    return { N, V: V * s, M: M * s };
  };
  /** stations to evaluate along an element: ends, middle, and the point of zero shear */
  TR.elStations = function (e, f, q) {
    const xs = [0, e.L / 2, e.L];
    if (q && q.qy) { const x0 = -f[1] / q.qy; if (x0 > 0 && x0 < e.L) xs.push(x0); }
    return xs;
  };
})(typeof window !== 'undefined' ? window : globalThis);
