/* Load takedown calculation engine. Pure functions, no DOM. */
(function (root) {
  'use strict';
  // all numbers come from data/ through the shared loader (rules 1-4)
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('../../../../shared/data.js');
  const D = ASC.data;
  const M = (ASC.model || require('../../../../shared/model.js').model);
  const num = (v) => (D.isMissing(v) ? NaN : +v); // missing input -> NaN -> shown as CHECK (rule 5)

  const uid = (p) => (p || 'id') + Math.random().toString(36).slice(2, 9);

  function defaultSettings() { return D.defaults('ltd'); }

  function newProject() {
    const levels = D.get('defaults/ltd.levels').map(l => ({ id: uid('L'), name: l.name, datum: l.datum }));
    return {
      version: 1,
      meta: { title: '', jobNo: '', block: '', ref: '', calcBy: '', checkedBy: '', date: new Date().toISOString().slice(0, 10), revision: '01', notes: '' },
      settings: defaultSettings(),
      levels,
      members: [],
      loads: {},          // loads[memberId][levelId] = {g, q}
      extras: [],         // {id, memberId, levelId, desc, g, q}
      areaLoads: {},      // areaLoads[levelId] = {g, q} kPa for tributary generation
      keyplan: null,
      legacy: null
    };
  }

  /** The one way a project enters the tool (rule 13): checked against data/schemas/ltd.project.json. */
  function loadProject(raw) {
    const p = M.load('ltd', raw, newProject);
    if (!p.levels.length) p.levels = newProject().levels;
    return p;
  }

  // ---- geometry helpers ----
  function levelIndex(project) {
    const m = {};
    project.levels.forEach((l, i) => { m[l.id] = i; });
    return m;
  }
  /** Height of the member lift BELOW level i (m). */
  function liftBelow(project, i) {
    const L = project.levels;
    if (i < L.length - 1) return Math.max(0, num(L[i].datum) - num(L[i + 1].datum));
    return Math.max(0, num(project.settings.baseLift));
  }
  /** Member size applicable at level index i (size stages: later stage applies from its level downward). */
  function sizeAt(project, m, i, li) {
    let b = +m.b || 0, d = +m.d || 0;
    (m.stages || []).forEach(s => {
      const si = li[s.fromLevel];
      if (si !== undefined && i >= si) { b = +s.b || 0; d = +s.d || 0; }
    });
    return { b, d };
  }
  /** Plan area of member section (m2). Column: rect b x d or circle dia b. Wall: t (b) x length (d). */
  function sectionArea(m, sz) {
    if (m.type === 'column' && m.shape === 'circ') return Math.PI * Math.pow(sz.b / 1000, 2) / 4;
    return (sz.b / 1000) * (sz.d / 1000);
  }
  function memberRange(project, m, li) {
    const n = project.levels.length;
    let top = li[m.topLevel]; let bot = li[m.bottomLevel];
    if (top === undefined) top = 0;
    if (bot === undefined) bot = n - 1;
    if (bot < top) { const t = top; top = bot; bot = t; }
    return [top, bot];
  }
  function wallLength(m) { return m.type === 'wall' ? (+m.d || 0) : 0; }

  function alphaN(n, psi0) {
    // EC1 6.2.2(2) eq 6.2: alpha_n = (2 + (n-2) psi0) / n, n > 2 storeys above
    if (n <= 2) return 1;
    return (2 + (n - 2) * psi0) / n;
  }

  function uls(s, G, Q) {
    if (s.combo === '6.10ab') {
      const a = s.gG * G + s.psi0 * s.gQ * Q;
      const b = s.xi * s.gG * G + s.gQ * Q;
      return Math.max(a, b);
    }
    return s.gG * G + s.gQ * Q;
  }

  /** Run the takedown. Returns { members: {id: result}, floors: [...], checks: [...] } */
  // the level whose typed loads a level uses: itself, or the typical level it is "same as"
  function sourceLevel(project, lid) {
    let id = lid, n = 0;
    while (n++ < 50) { const l = project.levels.find(x => x.id === id); if (!l || !l.sameAs || l.sameAs === id || !project.levels.some(x => x.id === l.sameAs)) return id; id = l.sameAs; }
    return lid;
  }
  function loadAt(project, mid, lid) { return ((project.loads[mid] || {})[sourceLevel(project, lid)]) || {}; }
  function calculate(project) {
    const s = project.settings;
    const li = levelIndex(project);
    const out = { members: {}, floors: [], checks: [] };
    const nL = project.levels.length;
    const floorAcc = project.levels.map(() => ({ g: 0, q: 0, sw: 0, uls: 0, sls: 0 }));

    const extrasBy = {};
    (project.extras || []).forEach(x => {
      const k = x.memberId + '|' + x.levelId;
      (extrasBy[k] = extrasBy[k] || []).push(x);
    });

    project.members.forEach(m => {
      const [top, bot] = memberRange(project, m, li);
      const rows = [];
      let G = 0, Qraw = 0, nQ = 0;
      for (let i = top; i <= bot; i++) {
        const lv = project.levels[i];
        const inp = loadAt(project, m.id, lv.id);
        const ex = extrasBy[m.id + '|' + lv.id] || [];
        const gIn = +inp.g || 0, qIn = +inp.q || 0;
        const gEx = ex.reduce((a, x) => a + (+x.g || 0), 0);
        const qEx = ex.reduce((a, x) => a + (+x.q || 0), 0);
        const gF = (gIn + gEx) * (1 + num(s.contG) / 100);
        const qF = (qIn + qEx) * (1 + num(s.contQ) / 100);
        const sz = sizeAt(project, m, i, li);
        const h = liftBelow(project, i);
        const sw = m.sw === false ? 0 : sectionArea(m, sz) * num(s.density) * h;
        G += gF + sw;
        Qraw += qF;
        if (qF > 0) nQ++;
        let factor = 1;
        if (s.llrMode === 'ec1') factor = alphaN(nQ, num(s.llrPsi0));
        else if (s.llrMode === 'percent') factor = 1 - num(s.llrPercent) / 100;
        const Q = Qraw * factor;
        const SLS = G + Q, ULS = uls(s, G, Q);
        rows.push({ levelId: lv.id, level: lv.name, i, gIn, qIn, gEx, qEx, gF, qF, sw, h, size: sz, G, Qraw, factor, Q, SLS, ULS, nQ });
        const fa = floorAcc[i];
        fa.g += gF; fa.q += qF; fa.sw += sw;
        fa.sls += gF + sw + qF;
      }
      const base = rows[rows.length - 1] || { G: 0, Q: 0, SLS: 0, ULS: 0 };
      const Lm = wallLength(m) / 1000;
      const res = {
        id: m.id, ref: m.ref, type: m.type, rows,
        baseG: base.G, baseQ: base.Q, baseSLS: base.SLS, baseULS: base.ULS,
        perM: m.type === 'wall' && Lm > 0 ? { G: base.G / Lm, Q: base.Q / Lm, SLS: base.SLS / Lm, ULS: base.ULS / Lm } : null,
        piles: (s.piles || []).map(p => ({ name: p.name, cap: +p.cap, ratio: p.cap > 0 ? base.SLS / p.cap : null, n: p.cap > 0 ? Math.ceil(base.SLS / p.cap - 1e-9) : null })),
        padArea: s.bearing > 0 ? base.SLS / s.bearing : null,
        padSide: s.bearing > 0 ? Math.sqrt(base.SLS / s.bearing) : null,
        minCol: s.colStress > 0 ? Math.sqrt(base.ULS * 1000 / s.colStress) : null
      };
      out.members[m.id] = res;
    });

    let cumULS = 0;
    project.levels.forEach((lv, i) => {
      const f = floorAcc[i];
      f.uls = uls(s, f.g + f.sw, f.q);
      cumULS += f.uls;
      const theta = num(s.theta0) * num(s.alphaH) * num(s.alphaM);
      out.floors.push({ levelId: lv.id, level: lv.name, datum: lv.datum, g: f.g, q: f.q, sw: f.sw, sls: f.sls, uls: f.uls, cumULS, theta, ehf: theta * f.uls });
    });

    out.checks = runChecks(project, out);
    return out;
  }

  function median(a) {
    if (!a.length) return 0;
    const b = a.slice().sort((x, y) => x - y); const m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }

  /** Rule-based input audit. Each check: {sev, rule, memberId, ref, level, msg}. Thresholds in settings.rules. */
  const RULES = {
    R00: 'Missing project input (CHECK)', R01: 'Duplicate member reference', R02: 'Missing section size', R03: 'Wall length missing', R04: 'Imposed more than dead (swapped?)',
    R05: 'Placeholder value (exactly 1 kN)', R06: 'Floor load much higher than typical', R07: 'Floor load much lower than typical',
    R08: 'Negative / uplift reaction', R09: 'No loads entered', R10: 'Gap: no load on a floor within the member run',
    R11: 'Sudden jump between adjacent floors', R12: 'Unusual Qk/Gk ratio', R13: 'Column stress at base too high for its size',
    R14: 'High wall line load', R15: 'Pile group large', R16: 'Not placed on keyplan', R17: 'Two members at the same position',
    R18: 'Extra load without description', R19: 'Level order / datum', R20: 'Loads entered outside the member run', R21: 'Same values on every floor of a non-typical member',
    R22: 'Self-weight switched off'
  };
  function defaultRules() { return D.get('standards/asc.ltd.audit'); }

  // ---- one function per audit rule (rule 16). Each adds its findings through ctx.add. ----
  // Member rules run per member, row rules per floor of the member's run, in this fixed order.
  const placed = (m) => m.x !== undefined && m.x !== null && m.x !== '';
  const MEMBER_RULES = [
    function R01(c, m) { if (c.refs[m.ref]) c.add('error', 'R01', m, '', `Duplicate member reference "${m.ref}"`); c.refs[m.ref] = 1; },
    function R02(c, m) { if (m.sw !== false && (!(+m.b) || (!(+m.d) && m.shape !== 'circ'))) c.add('warn', 'R02', m, '', 'No section size, so self-weight is zero'); },
    function R22(c, m) { if (m.sw === false && m.type === 'column') c.add('info', 'R22', m, '', 'Self-weight switched off for this column'); },
    function R03(c, m) { if (m.type === 'wall' && !(+m.d)) c.add('error', 'R03', m, '', 'Wall length missing, so kN/m cannot be calculated'); },
    function R16(c, m) { if (c.anyPlaced && !placed(m)) c.add('info', 'R16', m, '', 'Not placed on the keyplan'); },
    function R17(c, m) {
      if (!placed(m)) return;
      const k = Math.round(m.x / c.T.samePositionGrid) + ',' + Math.round(m.y / c.T.samePositionGrid);
      if (c.pos[k]) c.add('warn', 'R17', m, '', `Same position as ${c.pos[k]}`); else c.pos[k] = m.ref;
    },
    function R20(c, m) {
      const [top, bot] = memberRange(c.project, m, c.li), L = c.project.loads[m.id] || {}, lv = c.project.levels;
      lv.forEach((l, i) => { const v = L[l.id]; if ((i < top || i > bot) && v && (+v.g || +v.q)) c.add('warn', 'R20', m, l.name, `Load entered at ${l.name} but the member runs ${lv[top].name} to ${lv[bot].name}, so it is ignored`); });
    },
  ];
  const ROW_RULES = [
    function R04_R12(c, m, r, x) {
      const g = x.gIn, q = x.qIn, T = c.T;
      if (q > g * T.qgMax && g > 0 && q > T.swapMinQ) c.add('warn', 'R04', m, x.level, `Imposed ${fmt(q)} kN is more than ${T.qgMax === 1 ? '' : T.qgMax + 'x '}dead ${fmt(g)} kN. Check for swapped values.`);
      else if (g > T.lowQgMinG && q > 0 && q < g * T.qgMin) c.add('info', 'R12', m, x.level, `Qk/Gk = ${fmt(q / g, 2)} is unusually low`);
    },
    function R05(c, m, r, x) { if (x.gIn === 1 || x.qIn === 1) c.add('warn', 'R05', m, x.level, 'Value of exactly 1 kN looks like a placeholder'); },
    function R06(c, m, r, x) { const g = x.gIn, med = r.med; if (r.gs.length >= 3 && med > c.T.outlierMinMedianHigh && g > c.T.outlierHigh * med) c.add(x.gEx ? 'info' : 'warn', 'R06', m, x.level, `Dead ${fmt(g)} kN is ${fmt(g / med, 1)}x this member's typical floor (${fmt(med)} kN). If it is a transfer or plant load, record it as a named extra load.`); },
    function R07(c, m, r, x) { const g = x.gIn, med = r.med; if (r.gs.length >= 3 && med > c.T.outlierMinMedianLow && g > 0 && g < c.T.outlierLow * med) c.add('warn', 'R07', m, x.level, `Dead ${fmt(g)} kN is much lower than this member's typical floor (${fmt(med)} kN)`); },
    function R08(c, m, r, x) { if (x.gIn < 0 || x.qIn < 0) c.add('warn', 'R08', m, x.level, 'Negative (uplift) reaction entered'); },
    function R10(c, m, r, x, k) { if (r.any && k > r.firstLoaded && k < r.lastLoaded && !x.gIn && !x.qIn && !x.gEx && !x.qEx) c.add('warn', 'R10', m, x.level, `No load at ${x.level} although floors above and below are loaded`); },
    function R11(c, m, r, x, k) {
      if (k === 0) return; const rows = r.res.rows, p = rows[k - 1].gIn, g = x.gIn;
      if (p > c.T.jumpMinG && g > c.T.jumpMinG && (g / p > c.T.jump || p / g > c.T.jump)) c.add('info', 'R11', m, x.level, `Dead load changes from ${fmt(p)} kN at ${rows[k - 1].level} to ${fmt(g)} kN (${fmt(Math.max(g / p, p / g), 1)}x)`);
    },
  ];
  const RESULT_RULES = [
    function R09(c, m, r) { if (!r.any) c.add('info', 'R09', m, '', 'No loads entered'); },
    function R13(c, m, r) {
      if (m.type !== 'column') return; const last = r.res.rows[r.res.rows.length - 1]; if (!last) return;
      const A = sectionArea(m, last.size); if (!(A > 0)) return;
      const sig = r.res.baseULS / (A * 1e6) * 1000;
      if (sig > c.T.colStressMax) c.add('warn', 'R13', m, last.level, `Base ULS stress ${fmt(sig, 1)} N/mm² on ${fmt(A * 1e6, 0)} mm² is high for a concrete column (limit set at ${fmt(c.T.colStressMax, 0)} N/mm²)`);
    },
    function R14(c, m, r) { if (r.res.perM && r.res.perM.SLS > c.T.wallMax) c.add('info', 'R14', m, '', `Wall SLS line load ${fmt(r.res.perM.SLS)} kN/m exceeds ${c.T.wallMax} kN/m`); },
    function R15(c, m, r) { r.res.piles.forEach(pl => { if (pl.n > c.T.pileMax) c.add('info', 'R15', m, '', `${pl.n} no. ${pl.name} needed`); }); },
  ];
  function R18(c) { (c.project.extras || []).forEach(x => { const m = c.project.members.find(mm => mm.id === x.memberId); if (!String(x.desc || '').trim()) c.add('warn', 'R18', m, (c.project.levels[c.li[x.levelId]] || {}).name, 'Extra load has no description'); }); }
  function R19(c) {
    const L = c.project.levels;
    L.forEach((l, i) => {
      if (i >= L.length - 1) return;
      const a = +l.datum, b = +L[i + 1].datum;
      if (a < b) c.checks.push({ sev: 'error', rule: 'R19', level: l.name, msg: `Level ${l.name} datum is below ${L[i + 1].name}. Levels must be listed top to bottom.` });
      else if (a === b) c.checks.push({ sev: 'info', rule: 'R19', level: l.name, msg: `Level ${l.name} has the same datum as ${L[i + 1].name}, so no self-weight is added for the lift between them` });
    });
  }
  function R00(c) { // rule 5: missing project inputs are flagged, never guessed
    D.missing('ltd', c.project.settings).forEach(x => c.checks.unshift({ sev: 'error', rule: 'R00', level: '', msg: `CHECK: ${x.label} not entered` }));
    c.project.levels.forEach(l => { if (D.isMissing(l.datum)) c.checks.unshift({ sev: 'error', rule: 'R00', level: l.name, msg: `CHECK: datum of ${l.name} not entered` }); });
  }
  function R19names(c) { const names = {}; c.project.levels.forEach(l => { if (names[l.name]) c.checks.push({ sev: 'error', rule: 'R19', level: l.name, msg: `Level name ${l.name} is used twice` }); names[l.name] = 1; }); }

  /** Rule-based input audit. Each finding: {sev, rule, memberId, ref, level, msg}. Thresholds: data/standards (settings.rules overrides). */
  function runChecks(project, out) {
    const checks = [];
    const c = {
      project, checks, refs: {}, pos: {}, li: levelIndex(project),
      T: Object.assign(defaultRules(), project.settings.rules || {}),
      anyPlaced: project.members.some(placed),
      add: (sev, rule, m, level, msg) => checks.push({ sev, rule, memberId: m && m.id, ref: m && m.ref, level: level || '', msg }),
    };
    project.members.forEach(m => {
      MEMBER_RULES.forEach(f => f(c, m));
      const res = out.members[m.id]; if (!res) return;
      const gs = res.rows.map(x => x.gIn).filter(v => v > 0);
      const r = { res, gs, med: median(gs), any: false, firstLoaded: -1, lastLoaded: -1 };
      res.rows.forEach((x, k) => { if (x.gIn || x.qIn || x.gEx || x.qEx) { r.any = true; if (r.firstLoaded < 0) r.firstLoaded = k; r.lastLoaded = k; } });
      res.rows.forEach((x, k) => ROW_RULES.forEach(f => f(c, m, r, x, k)));
      RESULT_RULES.forEach(f => f(c, m, r));
    });
    R18(c); R19(c); R00(c); R19names(c);
    return checks;
  }

  function fmt(v, dp) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number' && isNaN(v)) return ASC.CHECK; // a missing input fed this value
    if (isNaN(v)) return '';
    dp = dp === undefined ? (Math.abs(v) >= 100 ? 0 : 1) : dp;
    return (+v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }

  // ---- Tributary areas: Voronoi by half-plane clipping, clipped to a boundary polygon ----
  function clipPoly(poly, a, b, c) {
    // keep points with a*x + b*y <= c
    const res = [];
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length];
      const pv = a * P[0] + b * P[1] - c, qv = a * Q[0] + b * Q[1] - c;
      if (pv <= 0) res.push(P);
      if ((pv <= 0) !== (qv <= 0)) {
        const t = pv / (pv - qv);
        res.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
      }
    }
    return res;
  }
  function polyArea(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(s) / 2;
  }
  /** Clip convex cell against a (possibly concave) boundary using Sutherland-Hodgman per boundary edge when boundary convex;
   *  for concave boundaries approximate by sampling: we use polygon intersection via clipping cell by boundary triangles fan. */
  function intersectConvexWithPolygon(cell, boundary) {
    // Ear-free approach: triangulate boundary by ear clipping, clip each triangle (convex) with the cell.
    const tris = triangulate(boundary);
    const parts = [];
    tris.forEach(t => {
      let p = cell.slice();
      for (let i = 0; i < 3 && p.length; i++) {
        const A = t[i], B = t[(i + 1) % 3];
        // inside is left of AB for CCW triangle
        const a = -(B[1] - A[1]), b = (B[0] - A[0]);
        // left side: (B-A) x (P-A) >= 0  ->  -(By-Ay)(Px-Ax) + (Bx-Ax)(Py-Ay) >= 0  -> a*Px + b*Py >= a*Ax + b*Ay
        p = clipPoly(p, -a, -b, -(a * A[0] + b * A[1]));
      }
      if (p.length >= 3) parts.push(p);
    });
    return parts;
  }
  function signedArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function triangulate(poly) {
    let pts = poly.slice();
    if (signedArea(pts) < 0) pts.reverse();
    const tris = []; let guard = 0;
    while (pts.length > 3 && guard++ < 10000) {
      let cut = false;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
        const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (cr <= 0) continue;
        let inside = false;
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j]; if (p === a || p === b || p === c) continue;
          if (ptInTri(p, a, b, c)) { inside = true; break; }
        }
        if (inside) continue;
        tris.push([a, b, c]); pts.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (pts.length === 3) tris.push(pts);
    return tris;
  }
  function ptInTri(p, a, b, c) {
    const s = (x, y, z) => (x[0] - z[0]) * (y[1] - z[1]) - (y[0] - z[0]) * (x[1] - z[1]);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }
  /** sites: [{memberId, x, y}] (walls contribute several sites). Returns {memberId: {area, polys:[...]}} */
  function tributary(sites, boundary) {
    const res = {};
    if (!boundary || boundary.length < 3 || !sites.length) return res;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    boundary.forEach(p => { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); });
    const pad = (maxx - minx + maxy - miny) * 2;
    const box = [[minx - pad, miny - pad], [maxx + pad, miny - pad], [maxx + pad, maxy + pad], [minx - pad, maxy + pad]];
    sites.forEach((s, i) => {
      let cell = box;
      for (let j = 0; j < sites.length && cell.length; j++) {
        if (i === j) continue;
        const o = sites[j];
        if (o.memberId === s.memberId) continue; // sites of the same wall share their cell
        const a = o.x - s.x, b = o.y - s.y;
        if (a === 0 && b === 0) continue;
        const c = (o.x * o.x + o.y * o.y - s.x * s.x - s.y * s.y) / 2;
        cell = clipPoly(cell, a, b, c);
      }
      if (cell.length < 3) return;
      const parts = intersectConvexWithPolygon(cell, boundary);
      const r = res[s.memberId] = res[s.memberId] || { area: 0, polys: [] };
      parts.forEach(p => { r.area += polyArea(p); r.polys.push(p); });
    });
    return res;
  }
  /** Sites for tributary analysis. Walls are split into points every `step` drawing units. Same-wall sites are not
   *  separated from each other, so each wall gets the union of the regions nearer to it than to any other member. */
  function tributarySites(project, step) {
    const sites = [];
    project.members.forEach(m => {
      if (m.x === undefined || m.x === null || m.x === '') return;
      if (m.type === 'wall' && m.x2 !== undefined && m.x2 !== null && m.x2 !== '') {
        const L = Math.hypot(m.x2 - m.x, m.y2 - m.y);
        const n = Math.max(2, Math.ceil(L / (step || 500)) + 1);
        for (let k = 0; k < n; k++) { const t = k / (n - 1); sites.push({ memberId: m.id, x: +m.x + t * (m.x2 - m.x), y: +m.y + t * (m.y2 - m.y) }); }
      } else sites.push({ memberId: m.id, x: +m.x, y: +m.y });
    });
    return sites;
  }

  const api = { RULES, defaultRules, uid, defaultSettings, newProject, loadProject, calculate, liftBelow, levelIndex, memberRange, sizeAt, sectionArea, alphaN, uls, fmt, tributary, tributarySites, polyArea, median, sourceLevel, loadAt };
  root.LTD = Object.assign(root.LTD || {}, api);
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
